import { useCallback, useMemo } from 'react'
import { folderRelativePathToIncludeGlob } from './file-explorer/content-search/file-search-include-pattern'
import {
  getRelativeAncestorDirs,
  toWorktreeRelativePath,
  treePathToAbsolute
} from './file-explorer-tree-relative-paths'
import type { FileExplorerLoadDirsOptions } from './use-file-explorer-dir-loads'
import type { FileTreeModelLike } from './file-tree-model-like'

export type TreeDirLoader = (
  treeDirs: readonly string[],
  options?: FileExplorerLoadDirsOptions
) => Promise<void>

/**
 * Folder loader keyed by tree paths; the listing itself loads worktree-relative folders. Unforced
 * loads include the way down to the tree root, since a folder lands only below listed parents.
 */
export function useTreeRootDirLoader(
  loadDirs: TreeDirLoader,
  treeRootPath: string | null,
  worktreePath: string | null
): TreeDirLoader {
  return useCallback(
    (treeDirs, options) => {
      if (!worktreePath || !treeRootPath) {
        return Promise.resolve()
      }
      const relativeDirs = treeDirs.map((dir) =>
        toWorktreeRelativePath(treePathToAbsolute(treeRootPath, dir), worktreePath)
      )
      if (options?.force) {
        return loadDirs(relativeDirs, options)
      }
      const scopeRoot = toWorktreeRelativePath(treeRootPath, worktreePath)
      return loadDirs(
        ['', ...getRelativeAncestorDirs(scopeRoot), scopeRoot, ...relativeDirs],
        options
      )
    },
    [loadDirs, treeRootPath, worktreePath]
  )
}

/** Include glob of the single selected folder (read by the global "find in folder" shortcut). */
export function useSelectedTreeFolderIncludeGlob(
  model: FileTreeModelLike | null,
  selectedPaths: Set<string>,
  treeRootPath: string | null,
  worktreePath: string | null
): string | undefined {
  return useMemo(() => {
    if (!model || !worktreePath || !treeRootPath || selectedPaths.size !== 1) {
      return undefined
    }
    const selected = [...selectedPaths][0]
    const treeRelative = toWorktreeRelativePath(selected, treeRootPath)
    if (!treeRelative) {
      return undefined
    }
    return model.getItem(treeRelative)?.isDirectory()
      ? folderRelativePathToIncludeGlob(
          toWorktreeRelativePath(selected, worktreePath),
          worktreePath
        )
      : undefined
  }, [model, selectedPaths, treeRootPath, worktreePath])
}
