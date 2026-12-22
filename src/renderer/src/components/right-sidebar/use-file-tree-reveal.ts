import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useAppStore } from '@/store/index'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { appStoreActions } from '@/store/actions'
import { getRelativePathInsideRoot } from '@/lib/path'
import type { PendingExplorerReveal } from '@/store/slices/editor/explorer/explorer-dir-state'
import { getRevealTarget } from './file-explorer/navigation/file-explorer-paths'
import type { TreeNode } from './file-explorer/tree/file-explorer-types'
import { getParentRelativeDir } from './file-explorer-loaded-dir-scope'
import {
  getRelativeAncestorDirs,
  normalizeTreeRelativePath,
  toWorktreeRelativePath
} from './file-explorer-tree-relative-paths'
import type { FileTreeModelLike } from './file-tree-model-like'
import type { TreeDirLoader } from './use-file-explorer-tree-root'
import { asDirectoryHandle } from './use-file-tree-model-sync'
import { useFileTreeVersion } from './use-file-tree-version'

/** The row's own spelling of a path: a tab can hold a composed (NFC) name of a decomposed (NFD) file. */
function findTreePath(model: FileTreeModelLike, relativePath: string): string | null {
  for (const spelling of [
    relativePath,
    relativePath.normalize('NFC'),
    relativePath.normalize('NFD')
  ]) {
    if (model.getItem(spelling)) {
      return spelling
    }
  }
  return null
}

function selectOnly(model: FileTreeModelLike, treePath: string): void {
  for (const selected of model.getSelectedPaths()) {
    if (normalizeTreeRelativePath(selected) !== treePath) {
      model.getItem(selected)?.deselect()
    }
  }
  model.getItem(treePath)?.select()
}

/** Reveal target if it exists in the tree; returns its tree path when it was revealed. */
function revealPath(
  model: FileTreeModelLike,
  relativePath: string,
  options: { focus: boolean; select: boolean }
): string | null {
  const treePath = findTreePath(model, relativePath)
  if (treePath === null) {
    return null
  }
  for (const ancestor of getRelativeAncestorDirs(treePath)) {
    asDirectoryHandle(model.getItem(ancestor))?.expand()
  }
  if (options.select) {
    selectOnly(model, treePath)
  }
  model.scrollToPath(treePath, { focus: options.focus, offset: 'nearest' })
  return treePath
}

type UseFileTreeRevealParams = {
  model: FileTreeModelLike | null
  activeWorktreeId: string | null
  worktreePath: string | null
  /** Directory tree paths are relative to (the worktree, or its display scope). */
  treeRootPath: string | null
  activeFileId: string | null
  /** The tree itself shows, not search results over it. */
  enabled: boolean
  /** Lists folders that were never expanded so a deep path gains a row. */
  loadDirs: TreeDirLoader
  /** Reads on in a partly listed folder; false when the host holds nothing more for it. */
  readOnInDir: (treeDir: string) => boolean
  buildNode: (treePath: string, isDirectory: boolean) => TreeNode | null
  /** Explicit reveal of a path outside a scoped tree; the request stays pending for the new root. */
  onRevealOutsideTree?: (absolutePath: string) => void
}

/**
 * Auto-reveal (active editor file follows into the tree, VS Code style) plus
 * explicit "Reveal in Explorer" requests from the store.
 */
export function useFileTreeReveal({
  model,
  activeWorktreeId,
  worktreePath,
  treeRootPath,
  activeFileId,
  enabled,
  loadDirs,
  readOnInDir,
  buildNode,
  onRevealOutsideTree
}: UseFileTreeRevealParams): void {
  const prevActiveFileIdRef = useRef<string | null>(null)
  const loadDirsRef = useRef(loadDirs)
  const readOnInDirRef = useRef(readOnInDir)
  const buildNodeRef = useRef(buildNode)
  const onRevealOutsideTreeRef = useRef(onRevealOutsideTree)
  useLayoutEffect(() => {
    loadDirsRef.current = loadDirs
    readOnInDirRef.current = readOnInDir
    buildNodeRef.current = buildNode
    onRevealOutsideTreeRef.current = onRevealOutsideTree
  })

  useEffect(() => {
    // A file opened while the tree is covered or not ready is followed once the tree shows.
    if (activeFileId === prevActiveFileIdRef.current || !enabled || !model || !treeRootPath) {
      return
    }
    prevActiveFileIdRef.current = activeFileId
    if (!activeFileId || !activeWorktreeId) {
      return
    }
    const state = useAppStore.getState()
    // Why: a pending manual reveal (Source Control → Reveal in Explorer) wins.
    if (state.pendingExplorerReveal) {
      return
    }
    const activeFile = state.openFiles.find((f) => f.id === activeFileId)
    if (
      !activeFile ||
      activeFile.worktreeId !== activeWorktreeId ||
      (activeFile.mode !== 'edit' && activeFile.mode !== 'markdown-preview')
    ) {
      return
    }
    // Why: passive follow never changes the explorer scope; files outside it just aren't revealed.
    const target = toWorktreeRelativePath(activeFile.filePath, treeRootPath)
    if (!target) {
      return
    }
    // Why: auto-reveal must not steal keyboard focus from the editor.
    const reveal = (): boolean =>
      prevActiveFileIdRef.current !== activeFileId ||
      revealPath(model, target, {
        focus: false,
        select: model.getSelectedPaths().length <= 1
      }) !== null
    if (reveal()) {
      return
    }
    void (async () => {
      await loadDirsRef.current(getRelativeAncestorDirs(target))
      if (!reveal()) {
        // A rename can rekey the active tab before its folder's change reaches the tree.
        await loadDirsRef.current([getParentRelativeDir(target)], { force: true })
        reveal()
      }
    })()
  }, [activeFileId, activeWorktreeId, enabled, model, treeRootPath])

  const pendingExplorerReveal = useAppStoreKey('pendingExplorerReveal')
  const requestedRef = useRef<PendingExplorerReveal | null>(null)
  // The request whose folders were read, successfully or not.
  const [settledRequest, setSettledRequest] = useState<PendingExplorerReveal | null>(null)
  const treeVersion = useFileTreeVersion(model)
  useEffect(() => {
    if (
      !pendingExplorerReveal ||
      !enabled ||
      !model ||
      !worktreePath ||
      !treeRootPath ||
      pendingExplorerReveal.worktreeId !== activeWorktreeId ||
      // Another pass already cleared it, for example by running its inline action.
      useAppStore.getState().pendingExplorerReveal !== pendingExplorerReveal
    ) {
      return
    }
    const { filePath, inlineAction } = pendingExplorerReveal
    const clear = (): void => appStoreActions.clearPendingExplorerReveal(pendingExplorerReveal)
    if (
      getRelativePathInsideRoot(filePath, worktreePath) !== null &&
      getRelativePathInsideRoot(filePath, treeRootPath) === null &&
      onRevealOutsideTreeRef.current
    ) {
      onRevealOutsideTreeRef.current(filePath)
      return
    }
    // Stops at the folder holding a node_modules or .git, which the tree never lists.
    const target = getRevealTarget(treeRootPath, filePath)
    const targetTreePath = target ? toWorktreeRelativePath(target.targetPath, treeRootPath) : ''
    if (!targetTreePath) {
      clear()
      return
    }
    const revealed = revealPath(model, targetTreePath, { focus: true, select: true })
    if (revealed !== null) {
      clear()
      const isExactTarget = targetTreePath === toWorktreeRelativePath(filePath, treeRootPath)
      const node =
        inlineAction && isExactTarget
          ? buildNodeRef.current(revealed, model.getItem(revealed)?.isDirectory() === true)
          : null
      if (node) {
        inlineAction?.run(node)
      }
      return
    }
    // Why: list the path's folders once per request; the rows land with a later tree version.
    if (requestedRef.current !== pendingExplorerReveal) {
      requestedRef.current = pendingExplorerReveal
      void loadDirsRef
        .current(getRelativeAncestorDirs(targetTreePath))
        .then(() => setSettledRequest(pendingExplorerReveal))
      return
    }
    if (settledRequest !== pendingExplorerReveal) {
      return
    }
    const missingFrom = [...getRelativeAncestorDirs(targetTreePath), targetTreePath].find(
      (path) => findTreePath(model, path) === null
    )
    const parent = getParentRelativeDir(missingFrom ?? targetTreePath)
    if (readOnInDirRef.current(parent)) {
      return
    }
    // The path is gone or hidden by a filter: show the nearest folder that does have a row.
    clear()
    if (parent && !inlineAction) {
      revealPath(model, parent, { focus: true, select: true })
    }
  }, [
    activeWorktreeId,
    enabled,
    model,
    pendingExplorerReveal,
    settledRequest,
    treeVersion,
    treeRootPath,
    worktreePath
  ])
}
