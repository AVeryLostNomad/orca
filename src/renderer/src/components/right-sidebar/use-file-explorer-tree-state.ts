import { useCallback, useMemo, useRef } from 'react'
import type React from 'react'
import type {
  FileTree,
  FileTreeDropResult,
  FileTreeRenameEvent,
  FileTreeRenamingItem
} from '@pierre/trees'
import { getRelativePathInsideRoot } from '@/lib/path'
import type { LocalPathOpenOwner } from '@/lib/files/os-open/local-path-open-guard'
import type { RuntimeFileListState } from '@/components/file-actions/quick-open/quick-open-file-list'
import type { Repo } from '../../../../shared/repository/repo-types'
import { isOutsideProjectEntry, getFileExplorerFolderLinks } from './file-explorer-folder-links'
import { toWorktreeRelativePath, treePathToAbsolute } from './file-explorer-tree-relative-paths'
import { useCreateInListedFolder } from './use-create-in-listed-folder'
import { useFileExplorerTreeModel } from './use-file-explorer-tree-model'
import { useTreeRootDirLoader, type TreeDirLoader } from './use-file-explorer-tree-root'
import { useFileTreeActivation, type FileTreeActivation } from './use-file-tree-activation'
import { useFileTreeCollapseAll } from './use-file-tree-collapse-all'
import { isFileTreeRenameInputActive, useFileTreeCreate } from './use-file-tree-create'
import { useFileTreeDragOut } from './use-file-tree-drag-out'
import { useFileTreeDrop } from './use-file-tree-drop'
import { useFileTreeNativeImport } from './use-file-tree-native-import'
import { useFileTreeNodeCommands, type FileTreeNodeCommands } from './use-file-tree-node-commands'
import { useFileTreeRename } from './use-file-tree-rename'
import { useFileTreeSelectionBridge } from './use-file-tree-selection-bridge'
import { useFileTreeWatch } from './use-file-tree-watch'
import type { FileExplorerReadActOptions } from './use-file-explorer-listing-refresh'

type UseFileExplorerTreeStateParams = {
  activeWorktreeId: string | null
  activeRepo: Repo | null
  worktreePath: string | null
  /** Directory the tree is rooted at (a Unity or sparse-checkout scope); defaults to the worktree. */
  treeRootPath: string | null
  /** The panel shows this workspace; stays true while search results cover the tree. */
  listening: boolean
  /** Files are only read here: no create, rename, move, delete or paste. */
  readOnly: boolean
  activeRepoSupportsGit: boolean
  showDotfiles: boolean
  showGitIgnoredFiles: boolean
  compactFolders: boolean
  pathOwner: LocalPathOpenOwner
}

export type FileExplorerTreeState = {
  model: FileTree | null
  fileList: RuntimeFileListState
  startingWslDistro: string | null
  selectedPaths: Set<string>
  activation: FileTreeActivation
  commands: FileTreeNodeCommands
  loadTreeDirs: TreeDirLoader
  readOnInTreeDir: (treeDir: string) => boolean
  startNew: (kind: 'file' | 'folder', parentAbsoluteDir: string) => void
  isCreatePending: boolean
  isRenameActive: () => boolean
  refresh: (options?: FileExplorerReadActOptions) => Promise<void>
  collapseAll: () => void
  nativeImport: ReturnType<typeof useFileTreeNativeImport>
  onRowDragStartCapture: (event: React.DragEvent<HTMLDivElement>) => void
  onRowDragEndCapture: (event: React.DragEvent<HTMLDivElement>) => void
}

/** The explorer's @pierre/trees model with everything that reads or changes files through it. */
export function useFileExplorerTreeState({
  activeWorktreeId,
  activeRepo,
  worktreePath,
  treeRootPath,
  listening,
  readOnly,
  activeRepoSupportsGit,
  showDotfiles,
  showGitIgnoredFiles,
  compactFolders,
  pathOwner
}: UseFileExplorerTreeStateParams): FileExplorerTreeState {
  // Why: model creation needs these callbacks up front; the handlers below
  // need the created model, so both route through render-updated refs.
  const selectionHandlerRef = useRef<(paths: readonly string[]) => void>(() => {})
  const renameHandlerRef = useRef<(event: FileTreeRenameEvent) => void>(() => {})
  const canRenameRef = useRef<(item: FileTreeRenamingItem) => boolean>(() => true)
  const canDragRef = useRef<() => boolean>(() => true)
  const canDropRef = useRef<(paths: readonly string[], directoryPath: string | null) => boolean>(
    () => true
  )
  const dropCompleteRef = useRef<(event: FileTreeDropResult) => void>(() => {})
  const {
    model,
    fileList,
    startingWslDistro,
    refreshFileList,
    refreshLoadedDirs,
    applyExternalFileMutations,
    getKnownFiles,
    isDirLoaded,
    loadDirs,
    readOnInDir,
    openFolderLink
  } = useFileExplorerTreeModel({
    activeWorktreeId,
    worktreePath,
    treeRootPath,
    enabled: listening,
    activeRepoSupportsGit,
    showDotfiles,
    showGitIgnoredFiles,
    compactFolders,
    onSelectionChange: (paths) => selectionHandlerRef.current(paths),
    onRename: (event) => renameHandlerRef.current(event),
    canRename: (item) => canRenameRef.current(item),
    canDrag: () => canDragRef.current(),
    canDrop: (paths, directoryPath) => canDropRef.current(paths, directoryPath),
    onDropComplete: (event) => dropCompleteRef.current(event)
  })
  const { operationOwner } = fileList
  const { selectedPaths, handleSelectionChange, applySelectedPaths } = useFileTreeSelectionBridge({
    model,
    treeRootPath
  })
  selectionHandlerRef.current = handleSelectionChange

  const rereadDirs = useCallback(
    (relativeDirs: readonly string[]): Promise<void> =>
      loadDirs(
        relativeDirs.filter((dir) => isDirLoaded(dir)),
        { force: true }
      ),
    [isDirLoaded, loadDirs]
  )
  // Re-reads one folder, so an action never relists everything that is open.
  const refreshDir = useCallback(
    async (dirPath: string): Promise<void> => {
      if (worktreePath && getRelativePathInsideRoot(dirPath, worktreePath) !== null) {
        await rereadDirs([toWorktreeRelativePath(dirPath, worktreePath)])
      }
    },
    [rereadDirs, worktreePath]
  )

  const create = useFileTreeCreate({
    model,
    activeWorktreeId,
    worktreePath,
    treeRootPath,
    operationOwner,
    refreshFileList,
    refreshDir,
    applyExternalFileMutations
  })
  const startNew = useCreateInListedFolder({
    createInFolder: create.startNew,
    isDirLoaded,
    loadDirs,
    readOnly,
    worktreePath
  })
  renameHandlerRef.current = useFileTreeRename({
    activeWorktreeId,
    worktreePath,
    treeRootPath,
    operationOwner,
    refreshFileList,
    applyExternalFileMutations,
    handleCreateCommit: create.handleRenameCommit
  })
  dropCompleteRef.current = useFileTreeDrop({
    model,
    activeWorktreeId,
    worktreePath,
    treeRootPath,
    operationOwner,
    refreshFileList,
    applyExternalFileMutations
  })
  const dragOut = useFileTreeDragOut({
    activeWorktreeId,
    treeRootPath,
    operationOwner,
    selectedPaths
  })
  const nativeImport = useFileTreeNativeImport({
    model,
    activeWorktreeId,
    worktreePath,
    treeRootPath,
    operationOwner,
    refreshDir,
    applySelectedPaths
  })
  const commands = useFileTreeNodeCommands({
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
  })
  const activation = useFileTreeActivation({
    model,
    activeWorktreeId,
    worktreePath,
    treeRootPath,
    operationOwner,
    buildNode: commands.buildNode,
    openFolderLink
  })

  // Rows listed through an outside folder link are browse-only; main refuses their writes.
  const isWritableTreePath = (treePath: string): boolean =>
    !readOnly &&
    activeWorktreeId !== null &&
    worktreePath !== null &&
    treeRootPath !== null &&
    !isOutsideProjectEntry(
      getFileExplorerFolderLinks(activeWorktreeId, worktreePath),
      toWorktreeRelativePath(treePathToAbsolute(treeRootPath, treePath), worktreePath)
    )
  canRenameRef.current = (item) => create.canRename(item) && isWritableTreePath(item.path)
  canDropRef.current = (paths, directoryPath) =>
    paths.every(isWritableTreePath) &&
    // Any child of the folder answers for it: links are recorded per parent.
    isWritableTreePath(directoryPath ? `${directoryPath.replace(/\/+$/, '')}/_` : '_')

  const modelRef = useRef(model)
  modelRef.current = model
  const createPendingRef = useRef(create.isCreatePending)
  createPendingRef.current = create.isCreatePending
  const nativeDragOverRef = useRef(nativeImport.isNativeDragOver)
  nativeDragOverRef.current = nativeImport.isNativeDragOver
  const isRenameActive = useCallback(
    () => createPendingRef.current || isFileTreeRenameInputActive(modelRef.current),
    []
  )
  canDragRef.current = () => !isRenameActive()
  const { isRowDragActive } = dragOut
  const isInteractionActive = useCallback(
    () => isRenameActive() || nativeDragOverRef.current || isRowDragActive(),
    [isRenameActive, isRowDragActive]
  )
  useFileTreeWatch({
    enabled: listening,
    activeWorktreeId,
    worktreePath,
    operationOwner,
    isInteractionActive,
    getKnownFiles,
    isDirLoaded,
    listingVersion: fileList.files,
    applyExternalFileMutations,
    rereadDirs,
    refreshLoadedDirs
  })

  const loadTreeDirs = useTreeRootDirLoader(loadDirs, treeRootPath, worktreePath)
  const readOnInTreeDir = useCallback(
    (treeDir: string): boolean =>
      worktreePath !== null &&
      treeRootPath !== null &&
      readOnInDir(toWorktreeRelativePath(treePathToAbsolute(treeRootPath, treeDir), worktreePath)),
    [readOnInDir, treeRootPath, worktreePath]
  )

  const collapseAll = useFileTreeCollapseAll(model, activeWorktreeId, treeRootPath)

  return useMemo(
    () => ({
      model,
      fileList,
      startingWslDistro,
      selectedPaths,
      activation,
      commands,
      loadTreeDirs,
      readOnInTreeDir,
      startNew,
      isCreatePending: create.isCreatePending,
      isRenameActive,
      refresh: refreshLoadedDirs,
      collapseAll,
      nativeImport,
      onRowDragStartCapture: dragOut.handleDragStartCapture,
      onRowDragEndCapture: dragOut.handleDragEndCapture
    }),
    [
      activation,
      collapseAll,
      commands,
      create.isCreatePending,
      dragOut.handleDragEndCapture,
      dragOut.handleDragStartCapture,
      fileList,
      isRenameActive,
      loadTreeDirs,
      model,
      nativeImport,
      readOnInTreeDir,
      refreshLoadedDirs,
      selectedPaths,
      startNew,
      startingWslDistro
    ]
  )
}
