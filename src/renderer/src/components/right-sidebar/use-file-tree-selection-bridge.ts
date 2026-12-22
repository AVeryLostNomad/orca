import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { joinPath } from '@/lib/path'
import {
  normalizeTreeRelativePath,
  toWorktreeRelativeDirSet
} from './file-explorer-tree-relative-paths'
import type { FileTreeModelLike } from './file-tree-model-like'

const EMPTY_SELECTION = new Set<string>()

type UseFileTreeSelectionBridgeResult = {
  /** Absolute paths mirrored from the tree's selection for menus and deletion. */
  selectedPaths: Set<string>
  handleSelectionChange: (relativePaths: readonly string[]) => void
  /** Push a selection back into the tree (deletion cleanup keeps survivors selected). */
  applySelectedPaths: (absolutePaths: Set<string>) => void
}

/** Mirrors tree selection (relative) into the absolute-path set the explorer commands use. */
export function useFileTreeSelectionBridge({
  model,
  treeRootPath
}: {
  model: FileTreeModelLike | null
  /** Directory tree paths are relative to (the worktree, or its Unity scope folder). */
  treeRootPath: string | null
}): UseFileTreeSelectionBridgeResult {
  const [selectedPaths, setSelectedPaths] = useState<Set<string>>(EMPTY_SELECTION)
  const treeRootPathRef = useRef(treeRootPath)
  const modelRef = useRef(model)
  useLayoutEffect(() => {
    treeRootPathRef.current = treeRootPath
    modelRef.current = model
  })

  // A tree recreated for another root or folder grouping starts with nothing selected.
  useEffect(() => setSelectedPaths(EMPTY_SELECTION), [model])

  const handleSelectionChange = useCallback((relativePaths: readonly string[]) => {
    const root = treeRootPathRef.current
    if (!root) {
      setSelectedPaths(EMPTY_SELECTION)
      return
    }
    setSelectedPaths(
      new Set(relativePaths.map((path) => joinPath(root, normalizeTreeRelativePath(path))))
    )
  }, [])

  const applySelectedPaths = useCallback((absolutePaths: Set<string>) => {
    const currentModel = modelRef.current
    const root = treeRootPathRef.current
    if (!currentModel || !root) {
      return
    }
    const nextRelative = toWorktreeRelativeDirSet(absolutePaths, root)
    for (const selected of currentModel.getSelectedPaths()) {
      if (!nextRelative.has(normalizeTreeRelativePath(selected))) {
        currentModel.getItem(selected)?.deselect()
      }
    }
    for (const relative of nextRelative) {
      const item = currentModel.getItem(relative)
      if (item && !item.isSelected()) {
        item.select()
      }
    }
    setSelectedPaths(new Set(absolutePaths))
  }, [])

  return { selectedPaths, handleSelectionChange, applySelectedPaths }
}
