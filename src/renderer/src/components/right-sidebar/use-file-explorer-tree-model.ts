import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type {
  FileTree,
  FileTreeDropResult,
  FileTreeRenameEvent,
  FileTreeRenamingItem
} from '@pierre/trees'
import { useAppStore } from '@/store/index'
import type { RuntimeFileListState } from '@/components/file-actions/quick-open/quick-open-file-list'
import {
  buildFileExplorerTreeInputPaths,
  passesFileExplorerTreeFilters,
  type FileExplorerTreeInputFilters
} from './file-explorer-tree-input'
import type { FileExplorerTreeFileMutation } from './file-explorer-tree-watch-mutations'
import { getFileExplorerFolderLinks, openFolderLinkAsDirectory } from './file-explorer-folder-links'
import { buildTreeModelBatchOps } from './file-explorer-tree-batch-operations'
import { createFileExplorerTree } from './create-file-explorer-tree'
import {
  normalizeTreeRelativePath,
  toWorktreeRelativeDirSet,
  toWorktreeRelativePath
} from './file-explorer-tree-relative-paths'
import { scopeTreeInputPaths, scopeTreeMutations } from './file-explorer-tree-scope'
import { moveStoredExpandedDirs } from './file-explorer-expanded-dir-moves'
import {
  expandRestoredTreeDirs,
  useFileTreeContentReset,
  useFileTreeGitStatus
} from './use-file-tree-model-sync'
import {
  useFileExplorerLoadedListing,
  type FileExplorerLoadedListingApi
} from './use-file-explorer-loaded-listing'
import type { FileExplorerDirsLoadedEvent } from './use-file-explorer-listing-state'
import { useFileTreeLoadMore } from './use-file-tree-load-more'
import { useHiddenUnityMetaRoots } from '@/components/unity/use-hidden-unity-meta-roots'

type UseFileExplorerTreeModelParams = {
  activeWorktreeId: string | null
  worktreePath: string | null
  /** Directory the tree is rooted at (a Unity Assets/Packages scope); defaults to the worktree. */
  treeRootPath?: string | null
  enabled: boolean
  activeRepoSupportsGit: boolean
  showDotfiles: boolean
  showGitIgnoredFiles: boolean
  /** Show a chain of single-child folders as one row. */
  compactFolders: boolean
  onSelectionChange: (relativePaths: readonly string[]) => void
  onRename: (event: FileTreeRenameEvent) => void
  canRename: (item: FileTreeRenamingItem) => boolean
  canDrag: (paths: readonly string[]) => boolean
  canDrop: (paths: readonly string[], directoryPath: string | null) => boolean
  onDropComplete: (event: FileTreeDropResult) => void
}

type UseFileExplorerTreeModelResult = Pick<
  FileExplorerLoadedListingApi,
  'startingWslDistro' | 'isDirLoaded' | 'loadDirs' | 'readOnInDir' | 'getKnownFiles'
> & {
  model: FileTree | null
  fileList: RuntimeFileListState
  ignoredSet: Set<string>
  refreshFileList: () => void
  /** Resolves once the root and every loaded folder are re-read. */
  refreshLoadedDirs: FileExplorerLoadedListingApi['refresh']
  /** Reconcile watcher/local mutations into both the model and the flat cache. */
  applyExternalFileMutations: (mutations: readonly FileExplorerTreeFileMutation[]) => void
  /** Show a worktree-relative link the host lists as a file as a folder, then list it; false when it can't be listed. */
  openFolderLink: (relativePath: string) => Promise<boolean>
}

/** One @pierre/trees model per active worktree, fed folder-by-folder as directories expand. */
export function useFileExplorerTreeModel({
  activeWorktreeId,
  worktreePath,
  treeRootPath = worktreePath,
  enabled,
  activeRepoSupportsGit,
  showDotfiles,
  showGitIgnoredFiles,
  compactFolders,
  onSelectionChange,
  onRename,
  canRename,
  canDrag,
  canDrop,
  onDropComplete
}: UseFileExplorerTreeModelParams): UseFileExplorerTreeModelResult {
  const modelRef = useRef<FileTree | null>(null)
  const dirsLoadedHandlerRef = useRef<(event: FileExplorerDirsLoadedEvent) => void>(() => {})
  const scopePrefix =
    worktreePath && treeRootPath ? toWorktreeRelativePath(treeRootPath, worktreePath) : ''
  const scopePrefixRef = useRef(scopePrefix)
  scopePrefixRef.current = scopePrefix
  const listing = useFileExplorerLoadedListing({
    enabled,
    activeWorktreeId,
    worktreePath,
    scopePrefix,
    activeRepoSupportsGit,
    hideIgnored: activeRepoSupportsGit && !showGitIgnoredFiles,
    onDirsLoaded: (event) => dirsLoadedHandlerRef.current(event)
  })
  const { ignoredSet, getKnownFiles, refresh, applyMutations } = listing
  const refreshFileList = useCallback(() => {
    void refresh()
  }, [refresh])

  const hiddenUnityMetaRoots = useHiddenUnityMetaRoots(activeWorktreeId, worktreePath)
  const filters = useMemo<FileExplorerTreeInputFilters>(
    () => ({ showDotfiles, showGitIgnoredFiles, ignoredSet, hiddenUnityMetaRoots }),
    [ignoredSet, showDotfiles, showGitIgnoredFiles, hiddenUnityMetaRoots]
  )
  const filtersRef = useRef(filters)
  filtersRef.current = filters

  const onSelectionChangeRef = useRef(onSelectionChange)
  onSelectionChangeRef.current = onSelectionChange
  const onRenameRef = useRef(onRename)
  onRenameRef.current = onRename
  const canRenameRef = useRef(canRename)
  canRenameRef.current = canRename
  const canDragRef = useRef(canDrag)
  canDragRef.current = canDrag
  const canDropRef = useRef(canDrop)
  canDropRef.current = canDrop
  const getDirStatusRef = useRef(listing.getDirStatus)
  getDirStatusRef.current = listing.getDirStatus
  const onDropCompleteRef = useRef(onDropComplete)
  onDropCompleteRef.current = onDropComplete

  const lastResetSignatureRef = useRef<string | null>(null)
  const buildInputPaths = useCallback(
    (inputFilters: FileExplorerTreeInputFilters): string[] =>
      scopeTreeInputPaths(
        scopePrefixRef.current,
        buildFileExplorerTreeInputPaths(getKnownFiles(), inputFilters)
      ),
    [getKnownFiles]
  )

  const [model, setModel] = useState<FileTree | null>(null)
  useEffect(() => {
    if (!activeWorktreeId) {
      setModel(null)
      return
    }
    lastResetSignatureRef.current = null
    const created = createFileExplorerTree({
      compactFolders,
      getDirStatus: (treePath) => {
        const relative = normalizeTreeRelativePath(treePath)
        const prefix = scopePrefixRef.current
        return getDirStatusRef.current(prefix ? `${prefix}/${relative}` : relative)
      },
      onSelectionChange: (paths) => onSelectionChangeRef.current(paths),
      canRename: (item) => canRenameRef.current(item),
      onRename: (event) => onRenameRef.current(event),
      canDrag: (paths) => canDragRef.current(paths),
      canDrop: (paths, directoryPath) => canDropRef.current(paths, directoryPath),
      onDropComplete: (event) => onDropCompleteRef.current(event)
    })
    modelRef.current = created
    setModel(created)
    return () => {
      modelRef.current = null
      created.cleanUp()
    }
  }, [activeWorktreeId, treeRootPath, compactFolders])

  useFileTreeContentReset({
    model,
    activeWorktreeId,
    treeRootPath,
    contentVersion: useMemo(
      () => [listing.listingVersion, filters],
      [listing.listingVersion, filters]
    ),
    buildInputPaths: () => buildInputPaths(filters),
    lastResetSignatureRef
  })
  const { isDirLoaded, loadDirs } = listing

  const applyModelMutations = useCallback(
    (
      mutations: readonly FileExplorerTreeFileMutation[],
      currentFilters: FileExplorerTreeInputFilters
    ): boolean => {
      const target = modelRef.current
      if (!target) {
        return true
      }
      const prefix = scopePrefixRef.current
      const scoped = scopeTreeMutations(prefix, mutations)
      if (scoped === null) {
        return false
      }
      const ops = buildTreeModelBatchOps(target, scoped, (treePath) =>
        passesFileExplorerTreeFilters(prefix ? `${prefix}/${treePath}` : treePath, currentFilters)
      )
      if (ops === null) {
        return false
      }
      try {
        if (ops.length > 0) {
          target.batch(ops)
        }
      } catch (error) {
        console.warn('[file-explorer] tree mutation batch failed; relisting', error)
        return false
      }
      lastResetSignatureRef.current = buildInputPaths(currentFilters).join('\n')
      return true
    },
    [buildInputPaths]
  )

  const applyExternalFileMutations = useCallback(
    (mutations: readonly FileExplorerTreeFileMutation[]) => {
      if (!model || mutations.length === 0) {
        return
      }
      const scoped = applyMutations(mutations)
      if (activeWorktreeId && worktreePath) {
        moveStoredExpandedDirs(activeWorktreeId, worktreePath, scoped)
      }
      if (scoped.length > 0 && !applyModelMutations(scoped, filtersRef.current)) {
        lastResetSignatureRef.current = null
        refreshFileList()
      }
    },
    [activeWorktreeId, applyModelMutations, applyMutations, model, refreshFileList, worktreePath]
  )

  const openFolderLink = useCallback(
    async (relativePath: string): Promise<boolean> => {
      if (!activeWorktreeId || !worktreePath) {
        return false
      }
      const links = getFileExplorerFolderLinks(activeWorktreeId, worktreePath)
      const tree = { applyMutations: applyExternalFileMutations, loadDirs, isDirLoaded }
      return openFolderLinkAsDirectory(links, relativePath, tree)
    },
    [activeWorktreeId, applyExternalFileMutations, isDirLoaded, loadDirs, worktreePath]
  )

  dirsLoadedHandlerRef.current = ({ mutations, ignoredSet: loadedIgnoredSet }) => {
    const target = modelRef.current
    if (!target || !activeWorktreeId || !worktreePath || !treeRootPath) {
      return
    }
    const currentFilters = {
      ...filtersRef.current,
      ignoredSet: new Set(loadedIgnoredSet)
    }
    if (!applyModelMutations(mutations, currentFilters)) {
      lastResetSignatureRef.current = null
      refreshFileList()
      return
    }
    expandRestoredTreeDirs(
      target,
      scopeTreeMutations(scopePrefix, mutations) ?? [],
      toWorktreeRelativeDirSet(
        useAppStore.getState().expandedDirs[activeWorktreeId] ?? [],
        treeRootPath
      )
    )
  }

  useFileTreeGitStatus({
    model,
    activeWorktreeId,
    activeRepoSupportsGit,
    showGitIgnoredFiles,
    ignoredSet,
    scopePrefix,
    dirStatusVersion: listing.dirStatusVersion
  })

  useFileTreeLoadMore({
    model,
    scopePrefix,
    listingVersion: listing.listingVersion,
    getDirsWithMore: listing.getDirsWithMore,
    loadMoreDir: listing.loadMoreDir
  })

  return {
    model,
    fileList: listing.fileList,
    ignoredSet,
    startingWslDistro: listing.startingWslDistro,
    refreshFileList,
    refreshLoadedDirs: refresh,
    applyExternalFileMutations,
    getKnownFiles,
    isDirLoaded,
    loadDirs,
    readOnInDir: listing.readOnInDir,
    openFolderLink
  }
}
