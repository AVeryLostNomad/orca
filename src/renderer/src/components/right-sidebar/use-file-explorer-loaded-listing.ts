import { useCallback, useMemo } from 'react'
import type { RuntimeFileListState } from '@/components/file-actions/quick-open/quick-open-file-list'
import { applyMutationsToLoadedListing } from './file-explorer-loaded-listing'
import type { FileExplorerTreeFileMutation } from './file-explorer-tree-watch-mutations'
import type { FileExplorerDirStatus } from './use-file-explorer-dir-status'
import { useFileExplorerDirLoads, type FileExplorerDirLoads } from './use-file-explorer-dir-loads'
import {
  useFileExplorerListingRefresh,
  type FileExplorerReadActOptions
} from './use-file-explorer-listing-refresh'
import {
  useFileExplorerListingState,
  type FileExplorerListingStateParams
} from './use-file-explorer-listing-state'
import { useFileExplorerListingTriggers } from './use-file-explorer-listing-triggers'

type UseFileExplorerLoadedListingParams = FileExplorerListingStateParams & { enabled: boolean }

export type FileExplorerLoadedListingApi = FileExplorerDirLoads & {
  fileList: RuntimeFileListState
  ignoredSet: Set<string>
  /** New identity whenever the cache is replaced or grows. */
  listingVersion: object
  /** The WSL distro a user act's refresh may be starting, else null. */
  startingWslDistro: string | null
  /** Load failure or slow read of a folder row. */
  getDirStatus: (relativeDir: string) => FileExplorerDirStatus | null
  /** New value whenever `getDirStatus` answers change. */
  dirStatusVersion: number
  getKnownFiles: () => readonly string[]
  isDirLoaded: (relativeDir: string) => boolean
  /** Scope watcher/local mutations to loaded folders, record them, and return the scoped set. */
  applyMutations: (
    mutations: readonly FileExplorerTreeFileMutation[]
  ) => FileExplorerTreeFileMutation[]
  /** Re-read the root and every loaded folder. */
  refresh: (options?: FileExplorerReadActOptions) => Promise<void>
}

/**
 * Directory-at-a-time listing for the explorer: the root and expanded folders
 * are read on demand, so repository size never caps what the tree can show.
 */
export function useFileExplorerLoadedListing({
  enabled,
  ...stateParams
}: UseFileExplorerLoadedListingParams): FileExplorerLoadedListingApi {
  const { activeWorktreeId, worktreePath, scopePrefix } = stateParams
  const state = useFileExplorerListingState(stateParams)
  const {
    listingRef,
    snapshot,
    ignoredSet,
    loading,
    loadError,
    startingWslDistro,
    operationOwner,
    waveLogRef,
    inFlightRef,
    dirStatus
  } = state
  const refresh = useFileExplorerListingRefresh(state)
  const { loadDirs, getDirsWithMore, loadMoreDir, readOnInDir } = useFileExplorerDirLoads(state)

  const applyMutations = useCallback(
    (mutations: readonly FileExplorerTreeFileMutation[]): FileExplorerTreeFileMutation[] => {
      const applied = applyMutationsToLoadedListing(listingRef.current, mutations)
      listingRef.current = { files: applied.files, loadedDirs: applied.loadedDirs }
      if (applied.scoped.length > 0) {
        waveLogRef.current?.push({ kind: 'mutations', mutations: applied.scoped })
      }
      return applied.scoped
    },
    [listingRef, waveLogRef]
  )

  const { connectionPending } = useFileExplorerListingTriggers({
    enabled,
    activeWorktreeId,
    worktreePath,
    scopePrefix,
    listingVersion: snapshot,
    loadError: startingWslDistro ? null : loadError,
    refresh,
    loadDirs,
    getDirLoadState: () => ({
      loadedDirs: listingRef.current.loadedDirs,
      failedDirs: dirStatus.failedDirs,
      inFlightDirs: inFlightRef.current
    }),
    forgetFailedDirs: dirStatus.clearFailures
  })

  const getKnownFiles = useCallback((): readonly string[] => listingRef.current.files, [listingRef])
  const isDirLoaded = useCallback(
    (relativeDir: string): boolean => listingRef.current.loadedDirs.has(relativeDir),
    [listingRef]
  )
  const fileList = useMemo<RuntimeFileListState>(
    () => ({
      files: snapshot.files,
      loading: loading || connectionPending,
      loadError,
      operationOwner
    }),
    [connectionPending, loadError, loading, operationOwner, snapshot]
  )

  return {
    fileList,
    ignoredSet,
    listingVersion: snapshot,
    startingWslDistro,
    getDirStatus: dirStatus.getDirStatus,
    dirStatusVersion: dirStatus.dirStatusVersion,
    getKnownFiles,
    isDirLoaded,
    applyMutations,
    loadDirs,
    getDirsWithMore,
    loadMoreDir,
    readOnInDir,
    refresh
  }
}
