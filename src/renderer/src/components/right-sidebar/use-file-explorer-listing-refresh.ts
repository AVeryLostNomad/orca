import { useCallback } from 'react'
import { useAppStore } from '@/store/index'
import { parseWslUncPath } from '../../../../shared/file-access/wsl-paths'
import {
  createFileExplorerDirReader,
  readFileExplorerDirs,
  readFileExplorerIgnoredPaths
} from './file-explorer-dir-reads'
import {
  assembleLoadedListing,
  countDirectChildren,
  replayWaveEntry,
  selectExpandedDirChain,
  withScopeRootExpanded,
  type LoadedListing
} from './file-explorer-loaded-listing'
import {
  getFileExplorerOperationOwner,
  getFileExplorerOwnerUnresolvedMessage
} from './file-explorer/navigation/file-explorer-operation-owner'
import { describeFileExplorerReadError } from './file-explorer/panel/file-explorer-read-error'
import { toWorktreeRelativeDirSet } from './file-explorer-tree-relative-paths'
import type { FileExplorerListingState } from './use-file-explorer-listing-state'

/** `wakeWslDistro` only for a user act: it may start a stopped WSL distro. */
export type FileExplorerReadActOptions = { wakeWslDistro?: boolean }

/** Re-reads the root and every loaded or expanded folder as one wave; only the newest wave lands. */
export function useFileExplorerListingRefresh({
  listingRef,
  publish,
  mergeIgnored,
  setLoading,
  setLoadError,
  setStartingWslDistro,
  setOperationOwner,
  epochRef,
  waveIdRef,
  waveLogRef,
  wakeWaveRef,
  afterWakeWaveRef,
  partialDirsRef,
  dirStatus,
  targetRef,
  hideIgnoredRef,
  scopePrefixRef,
  gitRef
}: FileExplorerListingState): (options?: FileExplorerReadActOptions) => Promise<void> {
  const { setFailures } = dirStatus

  const runRefreshWave = useCallback(
    async (
      worktreeId: string,
      root: string,
      { wakeWslDistro }: FileExplorerReadActOptions
    ): Promise<void> => {
      const epoch = epochRef.current
      const waveId = ++waveIdRef.current
      const isCurrent = (): boolean => epochRef.current === epoch && waveIdRef.current === waveId
      const owner = getFileExplorerOperationOwner(worktreeId)
      const reader = createFileExplorerDirReader(worktreeId, root, owner)
      if (!reader) {
        waveLogRef.current = null
        setLoadError(getFileExplorerOwnerUnresolvedMessage())
        setLoading(false)
        return
      }
      waveLogRef.current = []
      setLoading(true)
      const expanded = withScopeRootExpanded(
        toWorktreeRelativeDirSet(useAppStore.getState().expandedDirs[worktreeId] ?? [], root),
        scopePrefixRef.current
      )
      const dirs = [
        ...new Set(['', ...listingRef.current.loadedDirs, ...selectExpandedDirChain(expanded)])
      ]
      const { listings, partialDirs, failures } = await readFileExplorerDirs(reader, dirs, {
        wakeWslDistro,
        pagedEntryCounts: countDirectChildren(
          listingRef.current.files,
          partialDirsRef.current.keys()
        )
      })
      if (!isCurrent()) {
        return
      }
      if (!listings.has('')) {
        waveLogRef.current = null
        setLoadError(describeFileExplorerReadError(failures.get('')))
        setLoading(false)
        return
      }
      const assembled = assembleLoadedListing(listings)
      const ignoredQuery = gitRef.current
        ? readFileExplorerIgnoredPaths(worktreeId, root, assembled.files)
        : null
      const awaitedIgnored = ignoredQuery && hideIgnoredRef.current ? await ignoredQuery : null
      if (!isCurrent()) {
        return
      }
      let next: LoadedListing = assembled
      for (const entry of waveLogRef.current ?? []) {
        next = replayWaveEntry(next, entry)
      }
      waveLogRef.current = null
      listingRef.current = next
      partialDirsRef.current = partialDirs
      setFailures(failures)
      if (awaitedIgnored) {
        mergeIgnored(assembled.files, awaitedIgnored)
      }
      setOperationOwner(owner)
      setLoadError(null)
      setLoading(false)
      publish()
      if (ignoredQuery && !awaitedIgnored) {
        const ignoredPaths = await ignoredQuery
        if (epochRef.current === epoch) {
          mergeIgnored(assembled.files, ignoredPaths)
        }
      }
    },
    [
      epochRef,
      gitRef,
      hideIgnoredRef,
      listingRef,
      mergeIgnored,
      partialDirsRef,
      publish,
      scopePrefixRef,
      setFailures,
      setLoadError,
      setLoading,
      setOperationOwner,
      waveIdRef,
      waveLogRef
    ]
  )

  const refresh = useCallback(
    (options: FileExplorerReadActOptions = {}): Promise<void> => {
      const { activeWorktreeId: worktreeId, worktreePath: root } = targetRef.current
      if (!worktreeId || !root) {
        return Promise.resolve()
      }
      const wakeWave = wakeWaveRef.current
      if (wakeWave && !options.wakeWslDistro) {
        // Why: a background read is refused while the distro still boots, and being newer would
        // replace the listing the user is waiting for with "not running".
        if (afterWakeWaveRef.current === null) {
          afterWakeWaveRef.current = wakeWave.then(() => {
            afterWakeWaveRef.current = null
            const current = targetRef.current
            return current.activeWorktreeId === worktreeId && current.worktreePath === root
              ? runRefreshWave(worktreeId, root, {})
              : undefined
          })
        }
        return afterWakeWaveRef.current
      }
      const distro = options.wakeWslDistro ? parseWslUncPath(root)?.distro : undefined
      const wave = runRefreshWave(worktreeId, root, options)
      if (distro) {
        wakeWaveRef.current = wave
        setStartingWslDistro(distro)
        setLoadError(null)
        void wave.finally(() => {
          if (wakeWaveRef.current === wave) {
            wakeWaveRef.current = null
            setStartingWslDistro(null)
          }
        })
      }
      return wave
    },
    [afterWakeWaveRef, runRefreshWave, setLoadError, setStartingWslDistro, targetRef, wakeWaveRef]
  )

  return refresh
}
