import { useCallback, useState } from 'react'
import { toast } from 'sonner'
import { activateAndRevealWorktree } from '@/lib/workspace/activation/worktree-activation'
import { requireGitOwnerTarget } from '../sync/worktree-git-owner-target'
import type { RuntimeClientTarget } from '../../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { moveRuntimeGitChangesToWorktree } from '@/runtime/source-control/git/runtime-git-move-changes-client'
import { translate } from '@/i18n/i18n'
import type { GitStatusEntry } from '../../../../../../shared/git/status/git-status-types'
import { sourceControlConnectionId, useSourceControlScope } from '../panel/worktree-scope'
import { runGitPathMutationWithEditorsHeld } from './git-path-mutation-editor-hold'

export type MoveChangesTarget = {
  worktreeId: string
  worktreePath: string
  /** Display name for toasts. */
  label: string
}

/** Blocks other bulk actions until `move` settles, even when it throws. */
async function moveWhileBulkBlocked(
  setIsExecutingBulk: (value: boolean) => void,
  move: () => Promise<void>
): Promise<void> {
  setIsExecutingBulk(true)
  try {
    await move()
  } finally {
    setIsExecutingBulk(false)
  }
}

/** Owns the "Move changes to another worktree" dialog and its execution. */
export function useSourceControlMoveChanges({
  activeRepoTarget,
  activeWorktreeId,
  worktreePath,
  entries,
  unresolvedConflicts,
  isFolder,
  isExecutingBulk,
  setIsExecutingBulk,
  clearSelection,
  refreshActiveGitStatusAfterMutation
}: {
  activeRepoTarget: RuntimeClientTarget | null
  activeWorktreeId: string | null
  worktreePath: string | null
  entries: GitStatusEntry[]
  unresolvedConflicts: GitStatusEntry[]
  isFolder: boolean
  isExecutingBulk: boolean
  setIsExecutingBulk: (value: boolean) => void
  clearSelection: () => void
  refreshActiveGitStatusAfterMutation: () => Promise<void>
}) {
  const scope = useSourceControlScope()
  const [moveChangesDialogOpen, setMoveChangesDialogOpen] = useState(false)
  // Why: reset during render so a worktree switch never paints the previous dialog.
  const [moveDialogWorktreeId, setMoveDialogWorktreeId] = useState(activeWorktreeId)
  if (moveDialogWorktreeId !== activeWorktreeId) {
    setMoveDialogWorktreeId(activeWorktreeId)
    setMoveChangesDialogOpen(false)
  }

  // Why: the stash transfer needs a real git worktree family and refuses unmerged entries.
  const canMoveChanges =
    !isFolder &&
    entries.length > 0 &&
    unresolvedConflicts.length === 0 &&
    Boolean(worktreePath) &&
    Boolean(activeWorktreeId)

  const requestMoveChanges = useCallback((): void => {
    if (!canMoveChanges || isExecutingBulk) {
      return
    }
    setMoveChangesDialogOpen(true)
  }, [canMoveChanges, isExecutingBulk])

  const executeMoveChanges = useCallback(
    async (target: MoveChangesTarget) => {
      if (!worktreePath || !activeWorktreeId || isExecutingBulk) {
        return
      }
      setMoveChangesDialogOpen(false)
      await moveWhileBulkBlocked(setIsExecutingBulk, async () => {
        try {
          const result = await runGitPathMutationWithEditorsHeld(
            { worktreeId: activeWorktreeId, worktreePath, repoTarget: activeRepoTarget },
            entries.map((entry) => entry.path),
            () =>
              moveRuntimeGitChangesToWorktree(
                {
                  // Why: route the move by the repo OWNER host, not the focused runtime.
                  target: requireGitOwnerTarget(activeRepoTarget),
                  worktreeId: activeWorktreeId,
                  worktreePath,
                  connectionId: sourceControlConnectionId(scope, activeWorktreeId)
                },
                { worktreeId: target.worktreeId, worktreePath: target.worktreePath }
              )
          )
          switch (result.status) {
            case 'moved':
              toast.success(
                translate(
                  'auto.components.right.sidebar.SourceControl.moveChangesMoved',
                  'Moved changes to {{value0}}',
                  { value0: target.label }
                ),
                {
                  action: {
                    label: translate(
                      'auto.components.right.sidebar.SourceControl.moveChangesOpen',
                      'Open'
                    ),
                    onClick: () => activateAndRevealWorktree(target.worktreeId)
                  }
                }
              )
              clearSelection()
              break
            case 'conflicts':
              toast.warning(
                translate(
                  'auto.components.right.sidebar.SourceControl.moveChangesConflicts',
                  'Moved changes to {{value0}} with conflicts',
                  { value0: target.label }
                ),
                {
                  description: translate(
                    'auto.components.right.sidebar.SourceControl.moveChangesConflictsDetail',
                    'Resolve them there — a backup copy is kept in the git stash.'
                  ),
                  action: {
                    label: translate(
                      'auto.components.right.sidebar.SourceControl.moveChangesOpen',
                      'Open'
                    ),
                    onClick: () => activateAndRevealWorktree(target.worktreeId)
                  }
                }
              )
              clearSelection()
              break
            case 'nothing-to-move':
              toast.info(
                translate(
                  'auto.components.right.sidebar.SourceControl.moveChangesNothing',
                  'No changes to move'
                )
              )
              break
            case 'blocked':
            case 'failed':
              toast.error(
                translate(
                  'auto.components.right.sidebar.SourceControl.moveChangesFailed',
                  'Failed to move changes'
                ),
                { description: result.message }
              )
          }
          await refreshActiveGitStatusAfterMutation()
        } catch (error) {
          console.error('[SourceControl] move changes failed', error)
          toast.error(
            translate(
              'auto.components.right.sidebar.SourceControl.moveChangesFailed',
              'Failed to move changes'
            ),
            { description: error instanceof Error ? error.message : undefined }
          )
          // Why: the transfer may have partially advanced before the error; re-read rather than trust the cached status.
          await refreshActiveGitStatusAfterMutation()
        }
      })
    },
    [
      activeRepoTarget,
      activeWorktreeId,
      clearSelection,
      entries,
      isExecutingBulk,
      refreshActiveGitStatusAfterMutation,
      scope,
      setIsExecutingBulk,
      worktreePath
    ]
  )

  return {
    canMoveChanges,
    moveChangesDialogOpen,
    setMoveChangesDialogOpen,
    requestMoveChanges,
    executeMoveChanges
  }
}
