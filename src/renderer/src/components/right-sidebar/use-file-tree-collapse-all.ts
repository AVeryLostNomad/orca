import { useCallback } from 'react'
import type { FileTree } from '@pierre/trees'
import { appStoreActions } from '@/store/actions'
import { useAppStore } from '@/store/index'
import { toWorktreeRelativeDirSet } from './file-explorer-tree-relative-paths'
import { readFileTreeExpansionSnapshot } from './use-file-tree-expansion-sync'
import { asDirectoryHandle } from './use-file-tree-model-sync'

/** Collapses every folder the tree shows open and forgets the stored ones. */
export function useFileTreeCollapseAll(
  model: FileTree | null,
  activeWorktreeId: string | null,
  treeRootPath: string | null
): () => void {
  return useCallback(() => {
    if (!activeWorktreeId) {
      return
    }
    if (model && treeRootPath) {
      const stored = useAppStore.getState().expandedDirs[activeWorktreeId] ?? []
      for (const treeDir of new Set([
        ...readFileTreeExpansionSnapshot(model).visibleExpanded,
        ...toWorktreeRelativeDirSet(stored, treeRootPath)
      ])) {
        asDirectoryHandle(model.getItem(treeDir))?.collapse()
      }
    }
    appStoreActions.collapseAllDirs(activeWorktreeId)
  }, [activeWorktreeId, model, treeRootPath])
}
