import { useEffect, useLayoutEffect, useRef } from 'react'
import { normalizeTreeRelativePath } from './file-explorer-tree-relative-paths'
import { toScopedTreePath } from './file-explorer-tree-scope'
import type { FileTreeModelLike } from './file-tree-model-like'
import { useFileTreeVersion } from './use-file-tree-version'

/** Read the next page this many rows before a partly listed folder's last row scrolls into view. */
const LOAD_AHEAD_ROWS = 50

type VisibleTreeRow = { path: string }

/** Partly listed folders (tree paths, '' = the root) whose last row is within reach of `endIndex`. */
export function selectTreeDirsDueForMore(
  dirsWithMore: readonly string[],
  visibleRows: readonly VisibleTreeRow[],
  endIndex: number
): string[] {
  const lastRowByDir = new Map(dirsWithMore.map((dir) => [dir, -1]))
  visibleRows.forEach((row, index) => {
    const path = normalizeTreeRelativePath(row.path)
    for (const dir of dirsWithMore) {
      if (dir === '' || path.startsWith(`${dir}/`)) {
        lastRowByDir.set(dir, index)
      }
    }
  })
  // A collapsed folder has no child row to scroll to, so it waits for expand.
  return dirsWithMore.filter((dir) => {
    const last = lastRowByDir.get(dir) ?? -1
    return last !== -1 && last <= endIndex + LOAD_AHEAD_ROWS
  })
}

/** Lists more of a big remote folder as its end scrolls near, or as soon as it is expanded short. */
export function useFileTreeLoadMore({
  model,
  scopePrefix,
  listingVersion,
  getDirsWithMore,
  loadMoreDir
}: {
  model: (FileTreeModelLike & { getItemHeight: () => number }) | null
  scopePrefix: string
  listingVersion: object
  /** Worktree-relative folders the host holds more entries for. */
  getDirsWithMore: () => string[]
  loadMoreDir: (relativeDir: string) => void
}): void {
  const treeVersion = useFileTreeVersion(model)
  const checkRef = useRef(() => {})
  useLayoutEffect(() => {
    checkRef.current = () => {
      const dirs = getDirsWithMore()
      const container = model?.getFileTreeContainer()
      if (!model || !container || dirs.length === 0) {
        return
      }
      const worktreeDirByTreeDir = new Map<string, string>()
      for (const dir of dirs) {
        const treeDir = dir === scopePrefix ? '' : toScopedTreePath(scopePrefix, dir)
        if (treeDir !== null) {
          worktreeDirByTreeDir.set(treeDir, dir)
        }
      }
      const scroller = container.shadowRoot?.querySelector('[data-file-tree-virtualized-scroll]')
      const bottom = scroller ? scroller.scrollTop + scroller.clientHeight : 0
      const rows = model.getVisibleRows(0, model.getVisibleCount())
      for (const treeDir of selectTreeDirsDueForMore(
        [...worktreeDirByTreeDir.keys()],
        rows,
        Math.ceil(bottom / model.getItemHeight())
      )) {
        loadMoreDir(worktreeDirByTreeDir.get(treeDir) ?? treeDir)
      }
    }
  })

  useEffect(() => checkRef.current(), [model, treeVersion, listingVersion])

  useEffect(() => {
    const root = model?.getFileTreeContainer()?.shadowRoot
    if (!root) {
      return
    }
    let frame: number | null = null
    const onScroll = (): void => {
      if (frame === null) {
        frame = requestAnimationFrame(() => {
          frame = null
          checkRef.current()
        })
      }
    }
    // Why capture on the shadow root: scroll neither bubbles nor leaves it.
    root.addEventListener('scroll', onScroll, { capture: true, passive: true })
    return () => {
      root.removeEventListener('scroll', onScroll, { capture: true })
      if (frame !== null) {
        cancelAnimationFrame(frame)
      }
    }
  }, [model, treeVersion])
}
