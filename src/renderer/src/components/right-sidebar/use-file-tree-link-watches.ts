import { useCallback, useEffect, useLayoutEffect, useRef } from 'react'
import { joinPath } from '@/lib/path'
import { normalizeRuntimePathForComparison } from '../../../../shared/file-access/cross-platform-path'
import { getFileExplorerFolderLinks } from './file-explorer-folder-links'

type UseFileTreeLinkWatchesParams = {
  enabled: boolean
  activeWorktreeId: string | null
  worktreePath: string | null
  /** Local IPC watches only; SSH and runtime hosts watch through their own streams. */
  isLocal: boolean
  isDirLoaded: (relativeDir: string) => boolean
  /** New identity whenever the listing changes, so newly listed links get watched. */
  listingVersion: object
}

function releaseLinkWatch(absolutePath: string): void {
  void window.api.fs.unwatchWorktree({ worktreePath: absolutePath }).catch((error: unknown) => {
    console.warn('[file-explorer] could not stop watching folder link', absolutePath, error)
  })
}

/**
 * Watches each listed symlinked folder as its own root: the worktree watch never follows
 * a link, and main reports a link watch's events under the link's own spelling.
 * Returns whether an fs:changed root is one of these link watches.
 */
export function useFileTreeLinkWatches({
  enabled,
  activeWorktreeId,
  worktreePath,
  isLocal,
  isDirLoaded,
  listingVersion
}: UseFileTreeLinkWatchesParams): (rootPath: string) => boolean {
  // Comparison key → absolute link path.
  const watchedRef = useRef(new Map<string, string>())
  const isDirLoadedRef = useRef(isDirLoaded)
  useLayoutEffect(() => {
    isDirLoadedRef.current = isDirLoaded
  })

  useEffect(() => {
    const wanted = new Map<string, string>()
    if (enabled && isLocal && activeWorktreeId && worktreePath) {
      for (const link of getFileExplorerFolderLinks(activeWorktreeId, worktreePath).symlinks) {
        if (isDirLoadedRef.current(link)) {
          const absolutePath = joinPath(worktreePath, link)
          wanted.set(normalizeRuntimePathForComparison(absolutePath), absolutePath)
        }
      }
    }
    const watched = watchedRef.current
    for (const [key, absolutePath] of watched) {
      if (!wanted.has(key)) {
        watched.delete(key)
        releaseLinkWatch(absolutePath)
      }
    }
    for (const [key, absolutePath] of wanted) {
      if (!watched.has(key)) {
        watched.set(key, absolutePath)
        void window.api.fs.watchWorktree({ worktreePath: absolutePath }).catch((error: unknown) => {
          console.warn('[file-explorer] could not watch folder link', absolutePath, error)
        })
      }
    }
  }, [enabled, isLocal, activeWorktreeId, worktreePath, listingVersion])

  useEffect(() => {
    const watched = watchedRef.current
    return () => {
      for (const absolutePath of watched.values()) {
        releaseLinkWatch(absolutePath)
      }
      watched.clear()
    }
  }, [])

  return useCallback(
    (rootPath: string) => watchedRef.current.has(normalizeRuntimePathForComparison(rootPath)),
    []
  )
}
