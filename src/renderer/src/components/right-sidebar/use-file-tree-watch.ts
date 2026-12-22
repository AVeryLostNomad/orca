import { useEffect, useLayoutEffect, useRef } from 'react'
import type { FsChangedPayload } from '../../../../shared/file-watch/filesystem-change-event'
import { normalizeRuntimePathForComparison } from '../../../../shared/file-access/cross-platform-path'
import { useAppStoreFields } from '@/store/use-app-store-keys'
import { workspaceOwnerKeys } from '@/lib/workspace/ownership/worktree-runtime-owner-state'
import type { FileExplorerOperationOwner } from './file-explorer/tree/file-explorer-types'
import {
  getFileExplorerWatchConnectionId,
  getFileExplorerWatchRuntimeEnvironmentId,
  subscribeFileExplorerWatch
} from './file-explorer/watching/file-explorer-watch-transport'
import { useWindowsDriveFocusRefresh } from './file-explorer/watching/file-explorer-windows-drive-focus-refresh'
import {
  mapFsEventsToTreeFileMutations,
  type FileExplorerTreeFileMutation
} from './file-explorer-tree-watch-mutations'
import { listFsEventParentDirs, scopeFsEventsToLoadedDirs } from './file-explorer-loaded-dir-scope'
import { useFileTreeLinkWatches } from './use-file-tree-link-watches'

const WATCH_FLUSH_RETRY_MS = 200
/** Folders re-read together for a burst of events that do not say what they created. */
const DIR_REREAD_DEBOUNCE_MS = 50
/** Past this many folders one refresh of everything listed costs less than separate re-reads. */
const MAX_REREAD_DIRS = 32

type UseFileTreeWatchParams = {
  /** Stays on while search results cover the tree, so returning needs no relist. */
  enabled: boolean
  activeWorktreeId: string | null
  worktreePath: string | null
  operationOwner: FileExplorerOperationOwner | undefined
  /** Defer reconciliation while an inline rename/create or drag is in flight. */
  isInteractionActive: () => boolean
  getKnownFiles: () => readonly string[]
  isDirLoaded: (relativeDir: string) => boolean
  /** New identity whenever the listing changes. */
  listingVersion: object
  applyExternalFileMutations: (mutations: readonly FileExplorerTreeFileMutation[]) => void
  /** Re-reads listed folders (worktree-relative). */
  rereadDirs: (relativeDirs: readonly string[]) => void
  refreshLoadedDirs: () => Promise<void>
}

/**
 * Applies filesystem watcher events for the active worktree as @pierre/trees
 * mutations, escalating to a refresh of the loaded folders on overflow.
 *
 * Why: `useEditorExternalWatch` owns the watch IPC lifecycle; this hook only
 * subscribes to fs:changed for tree reconciliation.
 */
export function useFileTreeWatch({
  enabled,
  activeWorktreeId,
  worktreePath,
  operationOwner,
  isInteractionActive,
  getKnownFiles,
  isDirLoaded,
  listingVersion,
  applyExternalFileMutations,
  rereadDirs,
  refreshLoadedDirs
}: UseFileTreeWatchParams): void {
  // Why: subscriptions follow the selected worktree; host focus is only a
  // legacy default, not an ownership signal.
  const activeRuntimeEnvironmentId = useAppStoreFields(workspaceOwnerKeys, (s) =>
    getFileExplorerWatchRuntimeEnvironmentId(s, activeWorktreeId, operationOwner)
  )
  const watchConnectionId = useAppStoreFields(workspaceOwnerKeys, (s) =>
    getFileExplorerWatchConnectionId(s, activeWorktreeId, operationOwner)
  )

  const isInteractionActiveRef = useRef(isInteractionActive)
  const getKnownFilesRef = useRef(getKnownFiles)
  const isDirLoadedRef = useRef(isDirLoaded)
  const applyRef = useRef(applyExternalFileMutations)
  const rereadDirsRef = useRef(rereadDirs)
  const refreshRef = useRef(refreshLoadedDirs)
  useLayoutEffect(() => {
    isInteractionActiveRef.current = isInteractionActive
    getKnownFilesRef.current = getKnownFiles
    isDirLoadedRef.current = isDirLoaded
    applyRef.current = applyExternalFileMutations
    rereadDirsRef.current = rereadDirs
    refreshRef.current = refreshLoadedDirs
  })
  const isLinkWatchRoot = useFileTreeLinkWatches({
    enabled,
    activeWorktreeId,
    worktreePath,
    isLocal: operationOwner?.kind === 'local',
    isDirLoaded,
    listingVersion
  })
  useWindowsDriveFocusRefresh({
    worktreePath: enabled ? worktreePath : null,
    runtimeEnvironmentId: activeRuntimeEnvironmentId,
    refreshTreeRef: refreshRef
  })

  useEffect(() => {
    if (
      !enabled ||
      !worktreePath ||
      !activeWorktreeId ||
      activeRuntimeEnvironmentId === undefined
    ) {
      return
    }
    const currentWorktreePath = worktreePath
    let disposed = false
    const deferred: FsChangedPayload[] = []
    let flushTimer: ReturnType<typeof setTimeout> | null = null
    let rereadTimer: ReturnType<typeof setTimeout> | null = null
    const dirsToReread = new Set<string>()

    const scheduleReread = (dirs: readonly string[]): void => {
      for (const dir of dirs) {
        dirsToReread.add(dir)
      }
      if (rereadTimer !== null) {
        return
      }
      rereadTimer = setTimeout(() => {
        rereadTimer = null
        const pending = [...dirsToReread]
        dirsToReread.clear()
        if (pending.length > MAX_REREAD_DIRS) {
          void refreshRef.current()
        } else {
          rereadDirsRef.current(pending)
        }
      }, DIR_REREAD_DEBOUNCE_MS)
    }

    const process = (payload: FsChangedPayload): void => {
      // Why: churn inside never-listed folders must not force a relist.
      const scoped = scopeFsEventsToLoadedDirs(payload, currentWorktreePath, isDirLoadedRef.current)
      const { mutations, needsFullRelist } = mapFsEventsToTreeFileMutations({
        payload: scoped,
        worktreePath: currentWorktreePath,
        files: getKnownFilesRef.current()
      })
      if (needsFullRelist) {
        const dirs = listFsEventParentDirs(scoped, currentWorktreePath)
        if (dirs) {
          scheduleReread(dirs)
        } else {
          void refreshRef.current()
        }
        return
      }
      if (mutations.length > 0) {
        applyRef.current(mutations)
      }
    }

    const scheduleFlush = (): void => {
      if (flushTimer !== null) {
        return
      }
      flushTimer = setTimeout(() => {
        flushTimer = null
        if (disposed) {
          return
        }
        if (isInteractionActiveRef.current()) {
          scheduleFlush()
          return
        }
        for (const payload of deferred.splice(0)) {
          process(payload)
        }
      }, WATCH_FLUSH_RETRY_MS)
    }

    const handleFsChanged = (rootPayload: FsChangedPayload): void => {
      if (disposed) {
        return
      }
      let payload = rootPayload
      if (
        normalizeRuntimePathForComparison(payload.worktreePath) !==
        normalizeRuntimePathForComparison(currentWorktreePath)
      ) {
        if (payload.connectionId || !isLinkWatchRoot(payload.worktreePath)) {
          return
        }
        // Why: a folder-link watch reports under the link's path, and its events already name worktree paths.
        payload = { ...payload, worktreePath: currentWorktreePath }
      } else if (
        payload.events.some(
          (event) =>
            isLinkWatchRoot(event.absolutePath) ||
            (event.oldAbsolutePath !== undefined && isLinkWatchRoot(event.oldAbsolutePath))
        )
      ) {
        // Why: a retargeted link keeps its row and kind, so only a re-read replaces the old target's entries.
        void refreshRef.current()
        return
      }
      // Why: defer reconciliation during inline rename/create and drags so
      // model mutations don't cancel the user's in-flight gesture.
      if (isInteractionActiveRef.current() || deferred.length > 0) {
        deferred.push(payload)
        scheduleFlush()
        return
      }
      process(payload)
    }

    const unsubscribe = subscribeFileExplorerWatch(
      activeRuntimeEnvironmentId,
      watchConnectionId,
      handleFsChanged
    )

    return () => {
      disposed = true
      unsubscribe()
      if (flushTimer !== null) {
        clearTimeout(flushTimer)
        flushTimer = null
      }
      if (rereadTimer !== null) {
        clearTimeout(rereadTimer)
      }
      if (deferred.length > 0 || rereadTimer !== null) {
        // Why: events dropped mid-gesture still need reconciling; a relist
        // covers them once the new subscription (or re-enable) settles.
        deferred.length = 0
        void refreshRef.current()
      }
    }
  }, [
    enabled,
    worktreePath,
    activeWorktreeId,
    activeRuntimeEnvironmentId,
    watchConnectionId,
    isLinkWatchRoot
  ])
}
