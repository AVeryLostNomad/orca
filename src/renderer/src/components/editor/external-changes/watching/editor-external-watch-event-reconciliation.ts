import { useAppStore } from '@/store'
import { externalChangePathKeyFor } from '@/components/editor/external-change-path-key'
import {
  indexEditorExternalWatchBatchPaths,
  type EditorExternalWatchBatchPathIndex
} from '@/components/editor/external-changes/editor-external-watch-path-index'
import { getRecentSelfWrite } from '@/components/editor/external-changes/editor-self-write-registry'
import {
  hasActiveEditorPathMoves,
  isActiveMoveSourcePath
} from '@/components/editor/file-ownership/editor-path-move-inflight'
import { normalizeRuntimePathForComparison } from '../../../../../../shared/file-access/cross-platform-path'
import type { FsChangedPayload } from '../../../../../../shared/file-watch/filesystem-change-event'
import {
  ORCA_WORKTREE_FILE_CHANGE_EVENT,
  type WorktreeFileChangeEventDetail
} from '../../../../runtime/files/watching/worktree-file-change-event'
import {
  getLocalWindowsWslAliasOption,
  type EditorExternalWatchTarget
} from './editor-external-watch-targets'
import {
  scheduleDebouncedEditorExternalReload,
  scheduleEditorChangedOnDiskMark,
  scheduleEditorSelfMoveEchoVerification,
  scheduleSelfWriteAwareEditorExternalReload,
  type EditorExternalWatchNotification
} from './editor-external-watch-disk-verification'
import {
  hasPendingDocumentProbe,
  reconcileEditorTabsAfterOverflow,
  settleCaseOnlyRenamedDocuments,
  settleDocumentsBelowChangedFolder,
  supersedeOverflowProbesForBatch
} from './editor-external-watch-overflow'
import { hasRenameCorrelatedCreate } from './editor-external-watch-rename-correlation'
import { WATCH_BATCH_INTERVAL_MS } from '../../../../../../shared/file-watch/filesystem-watch-batch-window'
import type { WorkingDocument, WorkingDocumentId } from '@/store/slices/editor/working-document'

function isTargetList(
  found: EditorExternalWatchTarget | readonly EditorExternalWatchTarget[] | undefined
): found is readonly EditorExternalWatchTarget[] {
  return Array.isArray(found)
}

// Debounce macOS atomic delete/create halves for two batch intervals plus stat jitter, allowing recreation to cancel the tombstone.
export const EXTERNAL_MUTATION_DEBOUNCE_MS = WATCH_BATCH_INTERVAL_MS * 2 + 50

type PendingDelete = {
  documentId: WorkingDocumentId
  /** Absent below a deleted folder: that batch's shared timer settles the document from disk. */
  timer?: ReturnType<typeof setTimeout>
}

export function buildEditorExternalWatchEventHandler(
  // Several workspaces can share one root (two folder workspaces on a directory); each reconciles its own documents.
  findTargets: (
    worktreePath: string,
    runtimeEnvironmentId: string | null,
    connectionId: string | undefined
  ) => EditorExternalWatchTarget | readonly EditorExternalWatchTarget[] | undefined,
  withLinkEvents?: (payload: FsChangedPayload, runtimeId: string | null) => FsChangedPayload
): {
  handleFsChanged: (
    payload: FsChangedPayload,
    runtimeEnvironmentId?: string | null,
    onlyTarget?: EditorExternalWatchTarget
  ) => void
  /** A single-file watch's change: only its document reconciles, without workspace consumers or link copies. */
  reconcileFileWatch: (payload: FsChangedPayload, target: EditorExternalWatchTarget) => void
  dispose: () => void
} {
  const pendingDeletes = new Map<string, PendingDelete>()
  const folderDeleteTimers = new Set<ReturnType<typeof setTimeout>>()
  const clearPendingDelete = (key: string): void => {
    clearTimeout(pendingDeletes.get(key)?.timer)
    pendingDeletes.delete(key)
  }
  const pendingKey = (target: EditorExternalWatchTarget, absolutePath: string): string =>
    `${target.worktreeId}::${target.runtimeEnvironmentId ?? 'client'}::${
      target.documentPath !== undefined
        ? externalChangePathKeyFor(target.worktreePath)(target.documentPath)
        : absolutePath
    }`

  const handleFsChanged = (
    payload: FsChangedPayload,
    runtimeEnvironmentId: string | null = null,
    onlyTarget?: EditorExternalWatchTarget
  ): void => {
    // A re-watch resync is about one workspace; fanning it out would clear another's marks and reload its documents.
    const found =
      onlyTarget ?? findTargets(payload.worktreePath, runtimeEnvironmentId, payload.connectionId)
    const targets = isTargetList(found) ? found : found ? [found] : []
    if (targets.length === 0) {
      return
    }
    // This app-level hook owns watcher subscriptions; other consumers listen here so they don't fight over watch ownership.
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(
        new CustomEvent<WorktreeFileChangeEventDetail>(ORCA_WORKTREE_FILE_CHANGE_EVENT, {
          detail: { payload, runtimeEnvironmentId: targets[0].runtimeEnvironmentId }
        })
      )
    }
    // Why only for tabs: link copies serve tabs keyed by a link; other consumers track real paths.
    const reconciled = withLinkEvents?.(payload, runtimeEnvironmentId) ?? payload
    for (const target of targets) {
      reconcileTarget(reconciled, target)
    }
  }

  // Why: a folder delete says nothing about files below it on its own (it may be swapped back), so the disk decides after the debounce.
  const scheduleFolderDeleteSettle = (
    target: EditorExternalWatchTarget,
    belowDeletedFolders: EditorExternalWatchBatchPathIndex['documentsBelowDeletedFolders'],
    documents: Readonly<Record<WorkingDocumentId, WorkingDocument>>
  ): void => {
    const pending = new Map<string, PendingDelete>()
    for (const { documentId, normalizedDeletePath } of belowDeletedFolders) {
      const key = pendingKey(target, normalizedDeletePath)
      // Why: a file's own pending delete (or an earlier folder's) already decides this document.
      if (
        !pendingDeletes.has(key) &&
        !isActiveMoveSourcePath(
          target.worktreeId,
          target.runtimeEnvironmentId,
          documents[documentId].target.filePath
        )
      ) {
        const entry = { documentId }
        pendingDeletes.set(key, entry)
        pending.set(key, entry)
      }
    }
    if (pending.size === 0) {
      return
    }
    const timer = setTimeout(() => {
      folderDeleteTimers.delete(timer)
      const current = useAppStore.getState().workingDocuments
      const settling: WorkingDocument[] = []
      for (const [key, entry] of pending) {
        // A file create or a newer own delete replaced the entry and owns the document now.
        if (pendingDeletes.get(key) === entry) {
          pendingDeletes.delete(key)
          const document = current[entry.documentId]
          if (document) {
            settling.push(document)
          }
        }
      }
      settleDocumentsBelowChangedFolder(target, settling)
    }, EXTERNAL_MUTATION_DEBOUNCE_MS)
    folderDeleteTimers.add(timer)
  }

  const reconcileTarget = (payload: FsChangedPayload, target: EditorExternalWatchTarget): void => {
    // Why: one batch index keeps local WSL alias normalization out of event×document loops.
    const { workingDocuments: documentsAtStart, openFiles } = useAppStore.getState()
    const batchPaths = indexEditorExternalWatchBatchPaths(payload, documentsAtStart, openFiles, {
      worktreeId: target.worktreeId,
      worktreePath: target.worktreePath,
      runtimeEnvironmentId: target.runtimeEnvironmentId,
      documentPath: target.documentPath,
      ...getLocalWindowsWslAliasOption(target)
    })
    supersedeOverflowProbesForBatch(batchPaths, documentsAtStart)
    for (const createdPath of batchPaths.createOrUpdatePaths.keys()) {
      clearPendingDelete(pendingKey(target, createdPath))
    }

    // Only pay the per-id lookup to suppress a move's own source-delete while a move is live; otherwise the batch stays O(deletes).
    const deletedDocuments = hasActiveEditorPathMoves()
      ? batchPaths.deletedWorkingDocuments.filter(
          ({ documentId }) =>
            !isActiveMoveSourcePath(
              target.worktreeId,
              target.runtimeEnvironmentId,
              documentsAtStart[documentId].target.filePath
            )
        )
      : batchPaths.deletedWorkingDocuments
    if (deletedDocuments.length > 0) {
      const hasPairedCreate = hasRenameCorrelatedCreate(
        payload,
        deletedDocuments.map(({ documentId }) => documentsAtStart[documentId].target.filePath)
      )
      if (hasPairedCreate) {
        const { setWorkingDocumentExternalState } = useAppStore.getState()
        for (const { documentId } of deletedDocuments) {
          setWorkingDocumentExternalState(documentId, { externalMutation: 'renamed' })
        }
      } else {
        for (const { documentId, normalizedDeletePath } of deletedDocuments) {
          const key = pendingKey(target, normalizedDeletePath)
          clearPendingDelete(key)
          const timer = setTimeout(() => {
            pendingDeletes.delete(key)
            const state = useAppStore.getState()
            if (state.workingDocuments[documentId]) {
              state.setWorkingDocumentExternalState(documentId, { externalMutation: 'deleted' })
            }
          }, EXTERNAL_MUTATION_DEBOUNCE_MS)
          pendingDeletes.set(key, { documentId, timer })
        }
      }
    }
    if (batchPaths.caseOnlyRenamedDocuments.length > 0) {
      settleCaseOnlyRenamedDocuments(target, batchPaths.caseOnlyRenamedDocuments)
    }
    if (batchPaths.documentsBelowDeletedFolders.length > 0) {
      scheduleFolderDeleteSettle(target, batchPaths.documentsBelowDeletedFolders, documentsAtStart)
    }

    // Why: a reappearing file clears deleted/renamed tombstones, but a changed mark resolves only through reload/save.
    if (batchPaths.createOrUpdatePaths.size > 0 || batchPaths.hasFolderCreates) {
      const state = useAppStore.getState()
      const belowCreatedFolder: WorkingDocument[] = []
      for (const document of Object.values(state.workingDocuments)) {
        if (
          document.target.worktreeId !== target.worktreeId ||
          document.target.owner.runtimeEnvironmentId !== target.runtimeEnvironmentId
        ) {
          continue
        }
        const isMarkedGone =
          document.externalMutation === 'deleted' || document.externalMutation === 'renamed'
        if (isMarkedGone && batchPaths.matchesCreateOrUpdate(document)) {
          state.setWorkingDocumentExternalState(document.id, { externalMutation: undefined })
        } else if (
          // Why: a folder moved back reports only its own create; an in-flight answer may predate it.
          batchPaths.hasFolderCreates &&
          (isMarkedGone || hasPendingDocumentProbe(document.id)) &&
          batchPaths.isBelowCreatedFolder(document)
        ) {
          belowCreatedFolder.push(document)
        }
      }
      settleDocumentsBelowChangedFolder(target, belowCreatedFolder)
    }

    if (payload.events.some((event) => event.kind === 'overflow')) {
      reconcileEditorTabsAfterOverflow(target, payload.resync === true)
      return
    }

    for (const change of batchPaths.changes) {
      const documentIds = batchPaths.matchingDocumentIds(change)
      const matchesOtherView = batchPaths.matchesOtherView(change)
      // Allocate notifications only after matching an open file; most watched paths have none.
      if (documentIds.length === 0 && !matchesOtherView) {
        continue
      }
      const notification: EditorExternalWatchNotification = {
        worktreeId: target.worktreeId,
        worktreePath: target.worktreePath,
        relativePath: change.relativePath,
        runtimeEnvironmentId: target.runtimeEnvironmentId,
        documentPath: target.documentPath,
        ...getLocalWindowsWslAliasOption(target)
      }
      const state = useAppStore.getState()
      const selfMoveEchoIds: WorkingDocumentId[] = []
      const changedDocumentIds: WorkingDocumentId[] = []
      let cleanDocument: WorkingDocument | undefined
      for (const documentId of documentIds) {
        const document = state.workingDocuments[documentId]
        if (!document) {
          continue
        }
        if (!document.isDirty) {
          cleanDocument ??= document
          continue
        }
        const isSelfMoveEcho =
          document.pendingSelfMoveEcho !== undefined &&
          normalizeRuntimePathForComparison(document.pendingSelfMoveEcho.targetPath) ===
            normalizeRuntimePathForComparison(change.absolutePath)
        ;(isSelfMoveEcho ? selfMoveEchoIds : changedDocumentIds).push(documentId)
      }
      if (selfMoveEchoIds.length > 0) {
        scheduleEditorSelfMoveEchoVerification(target, selfMoveEchoIds, true)
      }
      if (changedDocumentIds.length > 0) {
        scheduleEditorChangedOnDiskMark(target, changedDocumentIds)
      }
      const recentSelfWrite = cleanDocument && getRecentSelfWrite(cleanDocument.id)
      if (cleanDocument && recentSelfWrite && !matchesOtherView) {
        scheduleSelfWriteAwareEditorExternalReload(
          target,
          notification,
          cleanDocument,
          recentSelfWrite
        )
      } else if (cleanDocument || matchesOtherView) {
        scheduleDebouncedEditorExternalReload(notification)
      }
    }
  }

  const dispose = (): void => {
    pendingDeletes.forEach((pending) => clearTimeout(pending.timer))
    pendingDeletes.clear()
    folderDeleteTimers.forEach((timer) => clearTimeout(timer))
    folderDeleteTimers.clear()
  }

  return { handleFsChanged, reconcileFileWatch: reconcileTarget, dispose }
}
