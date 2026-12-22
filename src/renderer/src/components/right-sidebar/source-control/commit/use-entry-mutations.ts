import { useCallback, useRef } from 'react'
import { requireGitOwnerTarget } from '../sync/worktree-git-owner-target'
import type { RuntimeClientTarget } from '../../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type { GitStatusEntry } from '../../../../../../shared/git/status/git-status-types'
import type { ConflictResolution } from '../../../../../../shared/source-control/listing/source-control-entry-actions'
import { requestEditorDocumentSave } from '@/components/editor/autosave/editor-autosave'
import { sourceControlConnectionId, useSourceControlScope } from '../panel/worktree-scope'
import { basename } from '@/lib/path'
import { useAppStore } from '@/store'
import {
  bulkDiscardRuntimeGitPaths,
  bulkUnstageRuntimeGitPaths,
  discardRuntimeGitPath,
  resolveRuntimeGitConflict,
  stageRuntimeGitPath,
  unstageRuntimeGitPath
} from '@/runtime/source-control/git/runtime-git-working-tree-client'
import type { RuntimeGitContext } from '@/runtime/source-control/git/runtime-git-client-context'
import {
  dismissSourceControlEntryFailureToast,
  showSourceControlEntryFailureToast
} from './source-control-entry-failure-toast'
import {
  runGitPathMutationWithEditorsHeld,
  workingDocumentsForGitPath
} from './git-path-mutation-editor-hold'

export function useSourceControlEntryMutations({
  activeRepoTarget,
  activeWorktreeId,
  worktreePath,
  refreshActiveGitStatusAfterMutation
}: {
  activeRepoTarget: RuntimeClientTarget | null
  activeWorktreeId: string | null
  worktreePath: string | null
  refreshActiveGitStatusAfterMutation: () => Promise<void>
}) {
  // Name the callback so Retry can reenter the same attempt.
  const scope = useSourceControlScope()
  const runEntryMutation = useCallback(
    async function runEntryMutation(
      operation: 'stage' | 'unstage',
      filePath: string,
      mutate: (context: RuntimeGitContext, filePath: string) => Promise<void>
    ): Promise<void> {
      if (!worktreePath) {
        return
      }
      try {
        const connectionId = sourceControlConnectionId(scope, activeWorktreeId ?? null)
        await mutate(
          {
            // Route mutations through workspace ownership rather than focused runtime.
            target: requireGitOwnerTarget(activeRepoTarget),
            worktreeId: activeWorktreeId,
            worktreePath,
            connectionId
          },
          filePath
        )
      } catch (error) {
        console.error(`[SourceControl] ${operation} failed`, error)
        showSourceControlEntryFailureToast({
          operation,
          filePath,
          error,
          worktreeId: activeWorktreeId,
          worktreeName: worktreePath ? basename(worktreePath) : null,
          onRetry: () => {
            void runEntryMutation(operation, filePath, mutate)
          }
        })
        return
      }
      // Clear only this worktree's failure slot; another worktree may have filled it while this attempt ran.
      dismissSourceControlEntryFailureToast(activeWorktreeId)
      // Refresh outside the mutation catch so its errors cannot be mislabeled as stage failures.
      await refreshActiveGitStatusAfterMutation()
    },
    [activeRepoTarget, worktreePath, activeWorktreeId, refreshActiveGitStatusAfterMutation, scope]
  )

  const handleStage = useCallback(
    (filePath: string): Promise<void> => runEntryMutation('stage', filePath, stageRuntimeGitPath),
    [runEntryMutation]
  )

  const handleUnstage = useCallback(
    (filePath: string, oldPath?: string): Promise<void> =>
      runEntryMutation(
        'unstage',
        filePath,
        oldPath
          ? (context, path) => bulkUnstageRuntimeGitPaths(context, [path, oldPath])
          : unstageRuntimeGitPath
      ),
    [runEntryMutation]
  )

  const resolvingConflictKeysRef = useRef(new Set<string>())
  const handleResolveConflict = useCallback(
    (entry: GitStatusEntry, resolution: ConflictResolution): Promise<void> => {
      // One resolution per file at a time: a second click could stage before an earlier delete lands.
      const resolvingKey = `${activeWorktreeId}\0${entry.path}`
      if (
        !activeWorktreeId ||
        !worktreePath ||
        !entry.conflictKind ||
        resolvingConflictKeysRef.current.has(resolvingKey)
      ) {
        return Promise.resolve()
      }
      // Staging drops Git's u record; tracking keeps the row's Resolved locally continuity.
      useAppStore.getState().trackConflictPath(activeWorktreeId, entry.path, entry.conflictKind)
      const editorTarget = {
        worktreeId: activeWorktreeId,
        worktreePath,
        relativePath: entry.path,
        runtimeEnvironmentId:
          activeRepoTarget?.kind === 'environment' ? activeRepoTarget.environmentId : null
      }
      const resolve = async (context: RuntimeGitContext, filePath: string): Promise<void> => {
        if (resolution !== 'keep_deletion') {
          // Stage what the user sees: an unsaved resolution must reach disk before git add reads it.
          await Promise.all(
            workingDocumentsForGitPath(editorTarget)
              .filter((document) => document.isDirty)
              .map((document) => requestEditorDocumentSave({ documentId: document.id }))
          )
          await resolveRuntimeGitConflict(context, filePath, resolution)
          return
        }
        // Hold autosave so an open tab cannot recreate the file the host removes.
        await runGitPathMutationWithEditorsHeld(
          { worktreeId: activeWorktreeId, worktreePath, repoTarget: activeRepoTarget },
          [entry.path],
          () => resolveRuntimeGitConflict(context, filePath, resolution)
        )
      }
      resolvingConflictKeysRef.current.add(resolvingKey)
      return runEntryMutation('stage', entry.path, resolve).finally(() => {
        resolvingConflictKeysRef.current.delete(resolvingKey)
      })
    },
    [activeRepoTarget, activeWorktreeId, runEntryMutation, worktreePath]
  )

  // Throw for bulk callers to aggregate; per-row callers report their own failures.
  const discardSingle = useCallback(
    async (filePath: string) => {
      if (!worktreePath || !activeWorktreeId) {
        return
      }
      const connectionId = sourceControlConnectionId(scope, activeWorktreeId)
      await runGitPathMutationWithEditorsHeld(
        { worktreeId: activeWorktreeId, worktreePath, repoTarget: activeRepoTarget },
        [filePath],
        () =>
          discardRuntimeGitPath(
            {
              // Route discard through workspace ownership rather than focused runtime.
              target: requireGitOwnerTarget(activeRepoTarget),
              worktreeId: activeWorktreeId,
              worktreePath,
              connectionId
            },
            filePath
          )
      )
    },
    [activeRepoTarget, activeWorktreeId, scope, worktreePath]
  )

  const discardMany = useCallback(
    async (filePaths: string[]) => {
      if (!worktreePath || !activeWorktreeId) {
        return
      }
      const connectionId = sourceControlConnectionId(scope, activeWorktreeId)
      await runGitPathMutationWithEditorsHeld(
        { worktreeId: activeWorktreeId, worktreePath, repoTarget: activeRepoTarget },
        filePaths,
        () =>
          bulkDiscardRuntimeGitPaths(
            {
              // Route discard through workspace ownership rather than focused runtime.
              target: requireGitOwnerTarget(activeRepoTarget),
              worktreeId: activeWorktreeId,
              worktreePath,
              connectionId
            },
            filePaths
          )
      )
    },
    [activeRepoTarget, activeWorktreeId, scope, worktreePath]
  )

  return {
    handleStage,
    handleUnstage,
    handleResolveConflict,
    discardSingle,
    discardMany
  }
}
