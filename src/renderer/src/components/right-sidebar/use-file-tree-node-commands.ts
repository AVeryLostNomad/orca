import { useCallback, useMemo } from 'react'
import type { FileTreeDirectoryHandle } from '@pierre/trees'
import { useAppStore } from '@/store/index'
import { appStoreActions } from '@/store/actions'
import { basename } from '@/lib/path'
import type { LocalPathOpenOwner } from '@/lib/files/os-open/local-path-open-guard'
import { createNewTerminalTab } from '@/components/terminal/tab-lifecycle/terminal-tab-create'
import type { Repo } from '../../../../shared/repository/repo-types'
import {
  buildAddProjectFromFolderModalData,
  canShowAddAsProjectAction
} from './file-explorer/navigation/file-explorer-add-project-action'
import { formatFileExplorerPathsForClipboard } from './file-explorer/selection/file-explorer-selection'
import { isPathEqualOrDescendant } from './file-explorer/navigation/file-explorer-paths'
import { folderRelativePathToIncludeGlob } from './file-explorer/content-search/file-search-include-pattern'
import {
  normalizeTreeRelativePath,
  toWorktreeRelativePath,
  treePathBasename,
  treePathToAbsolute
} from './file-explorer-tree-relative-paths'
import {
  fileExplorerOwnerReadOnly,
  type FileExplorerOperationOwner,
  type TreeNode
} from './file-explorer/tree/file-explorer-types'
import { getFileExplorerFolderLinks, isOutsideProjectEntry } from './file-explorer-folder-links'
import { useFileDeletion } from './file-explorer/mutations/useFileDeletion'
import { useFileDuplicate } from './file-explorer/mutations/useFileDuplicate'
import { useFileExplorerPaste } from './use-file-explorer-paste'
import type { FileTreeModelLike } from './file-tree-model-like'

type UseFileTreeNodeCommandsParams = {
  model: FileTreeModelLike | null
  activeWorktreeId: string | null
  worktreePath: string | null
  /** Directory tree paths are relative to (the worktree, or its display scope). */
  treeRootPath: string | null
  activeRepo: Repo | null
  operationOwner: FileExplorerOperationOwner | undefined
  selectedPaths: Set<string>
  applySelectedPaths: (absolutePaths: Set<string>) => void
  refreshDir: (dirPath: string) => Promise<void>
  /** Whose computer copied absolute paths are spelled for. */
  pathOwner: LocalPathOpenOwner
}

export type FileTreeNodeCommands = {
  /** Node for a tree-model path; its `relativePath` stays worktree-relative. */
  buildNode: (treePath: string, isDirectory: boolean) => TreeNode | null
  /** The tree root (workspace or Unity scope folder) as a folder node, for the empty-area menu. */
  rootNode: TreeNode | null
  isNodeExpanded: (node: TreeNode) => boolean
  /** Highlighted rows, else the given one: what a keyboard command acts on. */
  getCommandNodes: (focusedNode: TreeNode | null) => TreeNode[]
  deleteShortcutLabel: string
  copyPaths: (nodes: readonly TreeNode[], pathKind: 'absolute' | 'relative') => void
  copyPathsForNode: (node: TreeNode, pathKind: 'absolute' | 'relative') => void
  handleStartRename: (node: TreeNode) => void
  handleDuplicate: (node: TreeNode) => void
  /** Paste OS-clipboard files into an absolute directory of this workspace. */
  handlePaste: (targetDir: string) => void
  handleAddFolderAsProject: (node: TreeNode) => void
  canAddAsProject: (node: TreeNode) => boolean
  handleOpenInTerminal: (node: TreeNode) => void
  requestDelete: (node: TreeNode) => void
  requestDeleteAll: (nodes: readonly TreeNode[]) => void
  handleContextMenuDelete: (node: TreeNode) => void
  handleCollapseFolderSubtree: (node: TreeNode) => void
  handleFindInFolder: (node: TreeNode) => void
}

/** Context-menu command layer for the @pierre/trees pane, operating on tree paths. */
export function useFileTreeNodeCommands({
  model,
  activeWorktreeId,
  worktreePath,
  treeRootPath,
  activeRepo,
  operationOwner,
  selectedPaths,
  applySelectedPaths,
  refreshDir,
  pathOwner
}: UseFileTreeNodeCommandsParams): FileTreeNodeCommands {
  const isWindows = useMemo(() => navigator.userAgent.includes('Windows'), [])

  const buildNode = useCallback(
    (treePath: string, isDirectory: boolean): TreeNode | null => {
      if (!worktreePath || !treeRootPath) {
        return null
      }
      const treeRelative = normalizeTreeRelativePath(treePath)
      if (!treeRelative) {
        return null
      }
      const path = treePathToAbsolute(treeRootPath, treeRelative)
      const relativePath = toWorktreeRelativePath(path, worktreePath)
      const links = activeWorktreeId
        ? getFileExplorerFolderLinks(activeWorktreeId, worktreePath)
        : null
      return {
        name: treePathBasename(treeRelative),
        path,
        relativePath,
        isDirectory,
        ...(links?.symlinks.has(relativePath) ? { isSymlink: true } : {}),
        ...(links && isOutsideProjectEntry(links, relativePath)
          ? { outsideProject: true as const }
          : {}),
        depth: treeRelative.split('/').length - 1,
        operationOwner
      }
    },
    [activeWorktreeId, operationOwner, treeRootPath, worktreePath]
  )

  const rootNode = useMemo(
    (): TreeNode | null =>
      worktreePath && treeRootPath
        ? {
            name: basename(treeRootPath),
            path: treeRootPath,
            relativePath: toWorktreeRelativePath(treeRootPath, worktreePath),
            isDirectory: true,
            depth: -1,
            operationOwner
          }
        : null,
    [operationOwner, treeRootPath, worktreePath]
  )

  const treePathOf = useCallback(
    (node: TreeNode): string =>
      treeRootPath ? toWorktreeRelativePath(node.path, treeRootPath) : node.relativePath,
    [treeRootPath]
  )

  const isNodeExpanded = useCallback(
    (node: TreeNode): boolean => {
      const handle = model?.getItem(treePathOf(node))
      return handle?.isDirectory() ? (handle as FileTreeDirectoryHandle).isExpanded() : false
    },
    [model, treePathOf]
  )

  const buildSelectedNodes = useCallback((): TreeNode[] => {
    if (!model || !treeRootPath) {
      return []
    }
    const nodes: TreeNode[] = []
    for (const absolutePath of selectedPaths) {
      const relative = toWorktreeRelativePath(absolutePath, treeRootPath)
      const item = relative ? model.getItem(relative) : null
      const node = item ? buildNode(relative, item.isDirectory()) : null
      if (node) {
        nodes.push(node)
      }
    }
    return nodes
  }, [buildNode, model, selectedPaths, treeRootPath])

  const deletion = useFileDeletion({
    activeWorktreeId,
    closeFile: appStoreActions.closeFile,
    refreshDir,
    setSelectedPaths: applySelectedPaths,
    isWindows
  })

  const readOnly = fileExplorerOwnerReadOnly(operationOwner)

  const getCommandNodes = useCallback(
    (focusedNode: TreeNode | null): TreeNode[] => {
      const selectedNodes = buildSelectedNodes()
      return selectedNodes.length > 0 ? selectedNodes : focusedNode ? [focusedNode] : []
    },
    [buildSelectedNodes]
  )

  const copyPaths = useCallback(
    (nodes: readonly TreeNode[], pathKind: 'absolute' | 'relative') => {
      void window.api.ui.writeClipboardText(
        formatFileExplorerPathsForClipboard(nodes, pathKind, pathOwner)
      )
    },
    [pathOwner]
  )

  const copyPathsForNode = useCallback(
    (node: TreeNode, pathKind: 'absolute' | 'relative') =>
      copyPaths(selectedPaths.has(node.path) ? getCommandNodes(node) : [node], pathKind),
    [copyPaths, getCommandNodes, selectedPaths]
  )

  const handleStartRename = useCallback(
    (node: TreeNode) => {
      // Why: rows listed through an outside folder link are browse-only; main refuses their writes.
      if (!node.outsideProject && !readOnly) {
        model?.startRenaming(treePathOf(node))
      }
    },
    [model, readOnly, treePathOf]
  )

  const handleDuplicate = useFileDuplicate({ activeWorktreeId, worktreePath, refreshDir })

  const handlePaste = useFileExplorerPaste({
    activeWorktreeId,
    worktreePath,
    operationOwner,
    refreshDir,
    applySelectedPaths
  })

  // Rows listed through an outside folder link are browse-only; main refuses their writes.
  const requestDeleteAll = useCallback(
    (nodes: readonly TreeNode[]) => {
      if (!readOnly) {
        deletion.requestDeleteAll(nodes.filter((node) => !node.outsideProject))
      }
    },
    [deletion, readOnly]
  )

  const requestDelete = useCallback(
    (node: TreeNode) => requestDeleteAll([node]),
    [requestDeleteAll]
  )

  const handleContextMenuDelete = useCallback(
    (node: TreeNode) =>
      requestDeleteAll(selectedPaths.has(node.path) ? getCommandNodes(node) : [node]),
    [getCommandNodes, requestDeleteAll, selectedPaths]
  )

  const handleCollapseFolderSubtree = useCallback(
    (node: TreeNode) => {
      if (!model || !activeWorktreeId || !treeRootPath || !node.isDirectory) {
        return
      }
      const expanded = useAppStore.getState().expandedDirs[activeWorktreeId] ?? new Set<string>()
      for (const absoluteDir of [...expanded, node.path]) {
        if (!isPathEqualOrDescendant(absoluteDir, node.path)) {
          continue
        }
        const relative = toWorktreeRelativePath(absoluteDir, treeRootPath)
        const handle = relative ? model.getItem(relative) : null
        if (handle?.isDirectory()) {
          ;(handle as FileTreeDirectoryHandle).collapse()
        }
      }
      appStoreActions.collapseDirSubtree(activeWorktreeId, node.path)
    },
    [activeWorktreeId, model, treeRootPath]
  )

  const handleFindInFolder = useCallback(
    (node: TreeNode) => {
      if (!activeWorktreeId || !worktreePath || !node.isDirectory) {
        return
      }
      appStoreActions.showRightSidebarSearch({
        includePattern: folderRelativePathToIncludeGlob(node.relativePath, worktreePath)
      })
    },
    [activeWorktreeId, worktreePath]
  )

  const canAddAsProject = useCallback(
    (node: TreeNode) => canShowAddAsProjectAction(node, activeRepo),
    [activeRepo]
  )

  const handleAddFolderAsProject = useCallback(
    (node: TreeNode) => {
      if (!activeRepo || !canShowAddAsProjectAction(node, activeRepo)) {
        return
      }
      appStoreActions.openModal(
        'confirm-add-project-from-folder',
        buildAddProjectFromFolderModalData(node, activeRepo)
      )
    },
    [activeRepo]
  )

  const handleOpenInTerminal = useCallback(
    (node: TreeNode) => {
      if (!activeWorktreeId || !node.isDirectory) {
        return
      }
      createNewTerminalTab(activeWorktreeId, undefined, { startupCwd: node.path })
    },
    [activeWorktreeId]
  )

  return {
    buildNode,
    rootNode,
    isNodeExpanded,
    getCommandNodes,
    deleteShortcutLabel: deletion.deleteShortcutLabel,
    copyPaths,
    copyPathsForNode,
    handleStartRename,
    handleDuplicate,
    handlePaste,
    handleAddFolderAsProject,
    canAddAsProject,
    handleOpenInTerminal,
    requestDelete,
    requestDeleteAll,
    handleContextMenuDelete,
    handleCollapseFolderSubtree,
    handleFindInFolder
  }
}
