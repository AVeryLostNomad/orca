import { useCallback, useEffect, useRef, useState } from 'react'
import type { DirEntryCursor } from '../../../../shared/file-listing/file-dir-page'
import {
  mergeIgnoredPaths,
  type LoadedListing,
  type WaveReplayEntry
} from './file-explorer-loaded-listing'
import { getFileExplorerOperationOwner } from './file-explorer/navigation/file-explorer-operation-owner'
import type { FileExplorerTreeFileMutation } from './file-explorer-tree-watch-mutations'
import type { FileExplorerOperationOwner } from './file-explorer/tree/file-explorer-types'
import {
  createFileExplorerWorktreeSnapshots,
  fileExplorerListingSnapshotKey
} from './file-explorer/tree/file-explorer-worktree-snapshots'
import { useFileExplorerDirStatus } from './use-file-explorer-dir-status'

const EMPTY_LISTING: LoadedListing = { files: [], loadedDirs: new Set() }

type ListingSnapshot = {
  listing: LoadedListing
  ignored: Set<string>
  partialDirs: Map<string, DirEntryCursor>
}

/** Repaints a workspace's last listing on return while the first refresh re-reads it. */
const listingSnapshots = createFileExplorerWorktreeSnapshots<ListingSnapshot>()

export type FileExplorerDirsLoadedEvent = {
  mutations: readonly FileExplorerTreeFileMutation[]
  /** Includes the new children's classification when it was awaited. */
  ignoredSet: ReadonlySet<string>
}

export type FileExplorerListingStateParams = {
  activeWorktreeId: string | null
  worktreePath: string | null
  /** Worktree-relative tree root ('' = whole worktree); it and its ancestors load as if expanded. */
  scopePrefix: string
  activeRepoSupportsGit: boolean
  /** Hidden ignored rows must be classified before they reach the tree, or they flash. */
  hideIgnored: boolean
  /** Incremental folder loads, applied to the model without a reset. */
  onDirsLoaded: (event: FileExplorerDirsLoadedEvent) => void
}

/** What the listing holds for the shown workspace, restored on return and reset on a switch. */
export function useFileExplorerListingState({
  activeWorktreeId,
  worktreePath,
  scopePrefix,
  activeRepoSupportsGit,
  hideIgnored,
  onDirsLoaded
}: FileExplorerListingStateParams) {
  const listingRef = useRef<LoadedListing>(EMPTY_LISTING)
  const [snapshot, setSnapshot] = useState<{ files: string[] }>({ files: [] })
  const publish = useCallback(() => setSnapshot({ files: listingRef.current.files }), [])
  const ignoredRef = useRef<Set<string>>(new Set())
  const [ignoredSet, setIgnoredSet] = useState<Set<string>>(() => new Set())
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [startingWslDistro, setStartingWslDistro] = useState<string | null>(null)
  const [operationOwner, setOperationOwner] = useState<FileExplorerOperationOwner>({
    kind: 'unresolved'
  })

  // Why: worktree switches bump the epoch so late reads cannot land in the next tree.
  const epochRef = useRef(0)
  const waveIdRef = useRef(0)
  // Changes applied while a refresh is reading are replayed onto its result.
  const waveLogRef = useRef<WaveReplayEntry[] | null>(null)
  const wakeWaveRef = useRef<Promise<void> | null>(null)
  const afterWakeWaveRef = useRef<Promise<void> | null>(null)
  const inFlightRef = useRef(new Map<string, Promise<void>>())
  const partialDirsRef = useRef(new Map<string, DirEntryCursor>())
  // Failures are retried after a collapse/re-expand or a refresh.
  const dirStatus = useFileExplorerDirStatus()
  const { resetDirStatus } = dirStatus

  const targetRef = useRef({ activeWorktreeId, worktreePath })
  targetRef.current = { activeWorktreeId, worktreePath }
  const hideIgnoredRef = useRef(hideIgnored)
  hideIgnoredRef.current = hideIgnored
  const scopePrefixRef = useRef(scopePrefix)
  scopePrefixRef.current = scopePrefix
  const gitRef = useRef(activeRepoSupportsGit)
  gitRef.current = activeRepoSupportsGit
  const onDirsLoadedRef = useRef(onDirsLoaded)
  onDirsLoadedRef.current = onDirsLoaded

  const mergeIgnored = useCallback(
    (checkedPaths: readonly string[], ignoredPaths: readonly string[]): Set<string> => {
      ignoredRef.current = mergeIgnoredPaths(ignoredRef.current, checkedPaths, ignoredPaths)
      setIgnoredSet(ignoredRef.current)
      return ignoredRef.current
    },
    []
  )

  useEffect(() => {
    epochRef.current += 1
    const restored =
      activeWorktreeId && worktreePath
        ? listingSnapshots.take(fileExplorerListingSnapshotKey(activeWorktreeId, worktreePath))
        : undefined
    listingRef.current = restored?.listing ?? EMPTY_LISTING
    ignoredRef.current = restored?.ignored ?? new Set()
    partialDirsRef.current = restored?.partialDirs ?? new Map()
    inFlightRef.current.clear()
    waveLogRef.current = null
    wakeWaveRef.current = null
    afterWakeWaveRef.current = null
    resetDirStatus()
    setIgnoredSet(ignoredRef.current)
    setLoadError(null)
    setStartingWslDistro(null)
    setOperationOwner(
      restored ? getFileExplorerOperationOwner(activeWorktreeId) : { kind: 'unresolved' }
    )
    publish()
    return () => {
      epochRef.current += 1
      if (activeWorktreeId && worktreePath && listingRef.current.files.length > 0) {
        listingSnapshots.keep(fileExplorerListingSnapshotKey(activeWorktreeId, worktreePath), {
          listing: listingRef.current,
          ignored: ignoredRef.current,
          partialDirs: partialDirsRef.current
        })
      }
    }
  }, [activeWorktreeId, worktreePath, publish, resetDirStatus])

  return {
    listingRef,
    snapshot,
    publish,
    ignoredRef,
    ignoredSet,
    mergeIgnored,
    loading,
    setLoading,
    loadError,
    setLoadError,
    startingWslDistro,
    setStartingWslDistro,
    operationOwner,
    setOperationOwner,
    epochRef,
    waveIdRef,
    waveLogRef,
    wakeWaveRef,
    afterWakeWaveRef,
    inFlightRef,
    partialDirsRef,
    dirStatus,
    targetRef,
    hideIgnoredRef,
    scopePrefixRef,
    gitRef,
    onDirsLoadedRef
  }
}

export type FileExplorerListingState = ReturnType<typeof useFileExplorerListingState>
