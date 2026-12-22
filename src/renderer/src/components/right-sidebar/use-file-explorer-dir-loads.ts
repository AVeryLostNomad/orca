import { useCallback, useRef } from 'react'
import {
  createFileExplorerDirReader,
  partitionDirLoads,
  readFileExplorerDirs,
  readFileExplorerIgnoredPaths,
  trackInFlightDirLoad
} from './file-explorer-dir-reads'
import {
  appendDirPageToLoadedListing,
  applyDirReadsToLoadedListing,
  countDirectChildren,
  dirEntriesToKnownPaths
} from './file-explorer-loaded-listing'
import { getFileExplorerOperationOwner } from './file-explorer/navigation/file-explorer-operation-owner'
import type { FileExplorerTreeFileMutation } from './file-explorer-tree-watch-mutations'
import type { FileExplorerReadActOptions } from './use-file-explorer-listing-refresh'
import type { FileExplorerListingState } from './use-file-explorer-listing-state'

const NO_LOADED_DIRS: ReadonlySet<string> = new Set()

export type FileExplorerLoadDirsOptions = FileExplorerReadActOptions & {
  /** Re-read folders that are already listed. */
  force?: boolean
}

export type FileExplorerDirLoads = {
  /** Resolves once every requested folder is listed (or has failed). */
  loadDirs: (
    relativeDirs: readonly string[],
    options?: FileExplorerLoadDirsOptions
  ) => Promise<void>
  /** Listed folders whose host holds further entries and can be asked for them now. */
  getDirsWithMore: () => string[]
  /** Reads the next page of a folder too big for one remote reply. */
  loadMoreDir: (relativeDir: string) => void
  /** `loadMoreDir` for a reveal: true while a page is being read, false when none is left. */
  readOnInDir: (relativeDir: string) => boolean
}

/** Reads folders as they expand, and further pages of folders too big for one reply. */
export function useFileExplorerDirLoads({
  listingRef,
  publish,
  ignoredRef,
  mergeIgnored,
  epochRef,
  waveIdRef,
  waveLogRef,
  inFlightRef,
  partialDirsRef,
  dirStatus,
  targetRef,
  hideIgnoredRef,
  gitRef,
  onDirsLoadedRef
}: FileExplorerListingState): FileExplorerDirLoads {
  const { failedDirs, addFailure, clearFailures, watchSlowDirs } = dirStatus

  /** Classifies new rows, applies them unless the tree moved on, and publishes the grown listing. */
  const commitLoadedPaths = useCallback(
    async (
      childPaths: readonly string[],
      apply: () => readonly FileExplorerTreeFileMutation[] | null
    ): Promise<void> => {
      const epoch = epochRef.current
      const { activeWorktreeId: worktreeId, worktreePath: root } = targetRef.current
      const ignoredQuery =
        gitRef.current && worktreeId && root
          ? readFileExplorerIgnoredPaths(worktreeId, root, childPaths)
          : null
      const awaitedIgnored = ignoredQuery && hideIgnoredRef.current ? await ignoredQuery : null
      if (epochRef.current !== epoch) {
        return
      }
      const mutations = apply()
      if (!mutations) {
        return
      }
      const currentIgnored = awaitedIgnored
        ? mergeIgnored(childPaths, awaitedIgnored)
        : ignoredRef.current
      if (mutations.length > 0) {
        onDirsLoadedRef.current({ mutations, ignoredSet: currentIgnored })
      }
      publish()
      if (ignoredQuery && !awaitedIgnored) {
        void ignoredQuery.then((ignoredPaths) => {
          if (epochRef.current === epoch) {
            mergeIgnored(childPaths, ignoredPaths)
          }
        })
      }
    },
    [
      epochRef,
      gitRef,
      hideIgnoredRef,
      ignoredRef,
      mergeIgnored,
      onDirsLoadedRef,
      publish,
      targetRef
    ]
  )

  const loadDirsRef = useRef<FileExplorerDirLoads['loadDirs']>(() => Promise.resolve())
  const loadDirs = useCallback(
    (relativeDirs: readonly string[], options: FileExplorerLoadDirsOptions = {}): Promise<void> => {
      const { activeWorktreeId: worktreeId, worktreePath: root } = targetRef.current
      if (!worktreeId || !root) {
        return Promise.resolve()
      }
      const epoch = epochRef.current
      const { waiting, pending } = partitionDirLoads(
        relativeDirs,
        inFlightRef.current,
        options.force ? NO_LOADED_DIRS : listingRef.current.loadedDirs
      )
      if (options.force && waiting.length > 0) {
        // Why: a read already under way may predate the change that asked for this one.
        const busy = relativeDirs.filter((dir) => inFlightRef.current.has(dir))
        const reread = Promise.all(waiting).then(() =>
          epochRef.current === epoch ? loadDirsRef.current(busy, options) : undefined
        )
        waiting.splice(0, waiting.length, reread)
      }
      if (pending.length === 0) {
        return Promise.all(waiting).then(() => undefined)
      }

      const load = async (): Promise<void> => {
        const reader = createFileExplorerDirReader(
          worktreeId,
          root,
          getFileExplorerOperationOwner(worktreeId)
        )
        if (!reader) {
          return
        }
        const { listings, partialDirs, failures } = await readFileExplorerDirs(reader, pending, {
          wakeWslDistro: options.wakeWslDistro,
          pagedEntryCounts: countDirectChildren(
            listingRef.current.files,
            pending.filter((dir) => partialDirsRef.current.has(dir))
          )
        })
        if (epochRef.current !== epoch) {
          return
        }
        clearFailures(listings.keys())
        for (const [dir, error] of failures) {
          addFailure(dir, error)
          console.warn('[file-explorer] could not list folder', dir, error)
        }
        const childPaths = [...listings].flatMap(([dir, entries]) =>
          dirEntriesToKnownPaths(dir, entries)
        )
        await commitLoadedPaths(childPaths, () => {
          const applied = applyDirReadsToLoadedListing(listingRef.current, listings)
          listingRef.current = applied.listing
          for (const dir of applied.unattachedDirs) {
            addFailure(dir, null)
          }
          for (const dir of listings.keys()) {
            const more = partialDirs.get(dir)
            if (more) {
              partialDirsRef.current.set(dir, more)
            } else {
              partialDirsRef.current.delete(dir)
            }
          }
          waveLogRef.current?.push(...applied.replayEntries)
          return applied.mutations
        })
      }
      const promise = load().catch((error: unknown) => {
        console.warn('[file-explorer] folder load failed', error)
      })
      trackInFlightDirLoad(inFlightRef.current, pending, promise)
      watchSlowDirs(pending, promise)
      waiting.push(promise)
      return Promise.all(waiting).then(() => undefined)
    },
    [
      addFailure,
      clearFailures,
      commitLoadedPaths,
      epochRef,
      inFlightRef,
      listingRef,
      partialDirsRef,
      targetRef,
      waveLogRef,
      watchSlowDirs
    ]
  )
  loadDirsRef.current = loadDirs

  const getDirsWithMore = useCallback(
    (): string[] =>
      waveLogRef.current === null
        ? [...partialDirsRef.current.keys()].filter(
            (dir) =>
              listingRef.current.loadedDirs.has(dir) &&
              !inFlightRef.current.has(dir) &&
              !failedDirs.has(dir)
          )
        : [],
    [failedDirs, inFlightRef, listingRef, partialDirsRef, waveLogRef]
  )

  const loadMoreDir = useCallback(
    (relativeDir: string): void => {
      const { activeWorktreeId: worktreeId, worktreePath: root } = targetRef.current
      const after = partialDirsRef.current.get(relativeDir)
      if (!worktreeId || !root || !after || !getDirsWithMore().includes(relativeDir)) {
        return
      }
      const epoch = epochRef.current
      const waveId = waveIdRef.current
      const load = async (): Promise<void> => {
        const reader = createFileExplorerDirReader(
          worktreeId,
          root,
          getFileExplorerOperationOwner(worktreeId)
        )
        if (!reader) {
          return
        }
        const { entries, more } = await reader.readMore(relativeDir, after)
        // A refresh started meanwhile re-reads this folder from its first page.
        if (epochRef.current !== epoch || waveIdRef.current !== waveId) {
          return
        }
        await commitLoadedPaths(dirEntriesToKnownPaths(relativeDir, entries), () => {
          if (waveIdRef.current !== waveId || !listingRef.current.loadedDirs.has(relativeDir)) {
            return null
          }
          const applied = appendDirPageToLoadedListing(listingRef.current, relativeDir, entries)
          listingRef.current = applied.listing
          if (more) {
            partialDirsRef.current.set(relativeDir, more)
          } else {
            partialDirsRef.current.delete(relativeDir)
          }
          return applied.mutations
        })
      }
      const promise = load().catch((error: unknown) => {
        // Why recorded: it stops scrolling from retrying a failing host until the next refresh.
        if (epochRef.current === epoch) {
          addFailure(relativeDir, error)
        }
      })
      trackInFlightDirLoad(inFlightRef.current, [relativeDir], promise)
      watchSlowDirs([relativeDir], promise)
    },
    [
      addFailure,
      commitLoadedPaths,
      epochRef,
      getDirsWithMore,
      inFlightRef,
      listingRef,
      partialDirsRef,
      targetRef,
      waveIdRef,
      watchSlowDirs
    ]
  )

  const readOnInDir = useCallback(
    (relativeDir: string): boolean => {
      if (!partialDirsRef.current.has(relativeDir) || failedDirs.has(relativeDir)) {
        return false
      }
      loadMoreDir(relativeDir)
      return true
    },
    [failedDirs, loadMoreDir, partialDirsRef]
  )

  return { loadDirs, getDirsWithMore, loadMoreDir, readOnInDir }
}
