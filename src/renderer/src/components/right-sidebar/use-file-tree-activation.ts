import { useCallback, useRef } from 'react'
import type React from 'react'
import { toast } from 'sonner'
import { useAppStore } from '@/store/index'
import { appStoreActions } from '@/store/actions'
import { detectLanguage } from '../../../../shared/editor-language/editor-language-detect'
import { runtimeTargetEnvironmentId } from '@/runtime/rpc/targets/runtime-client-target'
import {
  statUserOpenedPath,
  type UserOpenedPathStat
} from '@/lib/files/access/user-opened-local-path'
import type { RuntimeFileOperationArgs } from '@/runtime/files/runtime-file-client-types'
import { translate } from '@/i18n/i18n'
import {
  fileExplorerOwnerReadOnly,
  type FileExplorerOperationOwner,
  type TreeNode
} from './file-explorer/tree/file-explorer-types'
import { getFileExplorerFolderLinks, isOutsideProjectEntry } from './file-explorer-folder-links'
import {
  getFileExplorerOwnerUnresolvedMessage,
  requireMatchingFileExplorerOperationRoute
} from './file-explorer/navigation/file-explorer-operation-owner'
import { toWorktreeRelativePath } from './file-explorer-tree-relative-paths'
import type { FileTreeModelLike } from './file-tree-model-like'
import { asDirectoryHandle } from './use-file-tree-model-sync'

export type FileTreeRowTarget = { relativePath: string; isFolder: boolean }

/** Resolve the tree row from a composed event escaping the shadow root. */
export function resolveFileTreeRowFromEvent(event: Event): FileTreeRowTarget | null {
  for (const element of event.composedPath()) {
    if (!(element instanceof HTMLElement)) {
      continue
    }
    // Why: clicks on the row's context-menu affordances or the inline rename
    // input must not count as file activation.
    if (
      element instanceof HTMLInputElement ||
      element.dataset.type === 'context-menu-trigger' ||
      element.dataset.type === 'context-menu-anchor'
    ) {
      return null
    }
    if (element.dataset.itemPath) {
      return {
        relativePath: element.dataset.itemPath,
        isFolder: element.dataset.itemType === 'folder'
      }
    }
  }
  return null
}

type UseFileTreeActivationParams = {
  model: FileTreeModelLike | null
  activeWorktreeId: string | null
  worktreePath: string | null
  /** Directory tree paths are relative to (the worktree, or its display scope). */
  treeRootPath: string | null
  operationOwner: FileExplorerOperationOwner | undefined
  /** Node for a tree-model path. */
  buildNode: (treePath: string, isDirectory: boolean) => TreeNode | null
  openFolderLink: (relativePath: string) => Promise<boolean>
}

export type FileTreeActivation = {
  /** Opens a file as a preview tab, or expands a symlinked folder in place. */
  openNode: (node: TreeNode) => void
  /** Keeps the tab `openNode` just previewed, or opens a permanent one. */
  pinNode: (node: TreeNode) => void
  handleClick: (event: React.MouseEvent<HTMLDivElement>) => void
  handleDoubleClick: (event: React.MouseEvent<HTMLDivElement>) => void
  handleKeyDown: (event: React.KeyboardEvent<HTMLDivElement>) => void
}

/**
 * File-open shim over the tree: @pierre/trees has no activation callback, so
 * wrapper-level listeners resolve rows from composed events. Directory
 * expand/collapse stays native to the library.
 */
export function useFileTreeActivation({
  model,
  activeWorktreeId,
  worktreePath,
  treeRootPath,
  operationOwner,
  buildNode,
  openFolderLink
}: UseFileTreeActivationParams): FileTreeActivation {
  const lastOpenRef = useRef<{ worktreeId: string; path: string; fileId?: string } | null>(null)

  // Why: with an embedded VS Code tab open for this worktree, file activation
  // hands off to that editor; Orca's editor stays the fallback if the handoff fails.
  const openInCodeServerTab = useCallback(
    async (absolutePath: string): Promise<boolean> => {
      const state = useAppStore.getState()
      if (!activeWorktreeId || state.codeServerStatus !== 'ready') {
        return false
      }
      const tab = (state.codeServerTabsByWorktree[activeWorktreeId] ?? [])[0]
      // Why: guard the preload surface — a stale preload (dev HMR) must fall
      // back to Orca's editor instead of throwing away the click.
      if (!tab || typeof window.api.codeServer.openFile !== 'function') {
        return false
      }
      try {
        const opened = await window.api.codeServer.openFile({ path: absolutePath })
        if (opened) {
          state.setActiveCodeServerTab(tab.id)
        }
        return opened
      } catch {
        return false
      }
    },
    [activeWorktreeId]
  )

  const openFileTab = useCallback(
    async (node: TreeNode, preview: boolean, escapesWorktree: boolean): Promise<void> => {
      if (!activeWorktreeId || !worktreePath) {
        return
      }
      const nodeOwner = node.operationOwner ?? operationOwner
      let runtimeEnvironmentId: string | null
      try {
        const route = requireMatchingFileExplorerOperationRoute(activeWorktreeId, nodeOwner)
        runtimeEnvironmentId = runtimeTargetEnvironmentId(route.target)
      } catch {
        toast.error(getFileExplorerOwnerUnresolvedMessage())
        return
      }
      const opened: NonNullable<typeof lastOpenRef.current> = {
        worktreeId: activeWorktreeId,
        path: node.path
      }
      if (preview) {
        lastOpenRef.current = opened
      }
      const language = detectLanguage(node.name)
      // Why: markdown stays in Orca's own viewer even when a VS Code tab is open.
      if (language !== 'markdown' && (await openInCodeServerTab(node.path))) {
        return
      }
      // Why: files reached through a link out of the project open by absolute path to keep user-named access.
      const outsideProject =
        escapesWorktree ||
        node.outsideProject === true ||
        isOutsideProjectEntry(
          getFileExplorerFolderLinks(activeWorktreeId, worktreePath),
          node.relativePath
        )
      opened.fileId = await appStoreActions.openFile(
        {
          filePath: node.path,
          relativePath: outsideProject ? node.path : node.relativePath,
          worktreeId: activeWorktreeId,
          runtimeEnvironmentId: runtimeEnvironmentId ?? undefined,
          ...(fileExplorerOwnerReadOnly(nodeOwner) ? { readOnly: true } : {}),
          language,
          mode: 'edit'
        },
        {
          preview,
          // Why: activating an Explorer file is a focus handoff even if the
          // rich editor finishes mounting after the row receives browser focus.
          focusEditor: true,
          // Why: explicit explorer opens must not inherit the active runtime;
          // "no runtime owner" is encoded via fallback suppression.
          suppressActiveRuntimeFallback: runtimeEnvironmentId === null
        }
      )
    },
    [activeWorktreeId, openInCodeServerTab, operationOwner, worktreePath]
  )

  const activateNode = useCallback(
    async (node: TreeNode, preview: boolean): Promise<void> => {
      if (!activeWorktreeId || !worktreePath || !treeRootPath || node.isDirectory) {
        return
      }
      const links = getFileExplorerFolderLinks(activeWorktreeId, worktreePath)
      if (!links.symlinks.has(node.relativePath)) {
        await openFileTab(node, preview, false)
        return
      }
      let context: RuntimeFileOperationArgs
      try {
        const route = requireMatchingFileExplorerOperationRoute(
          activeWorktreeId,
          node.operationOwner ?? operationOwner
        )
        context = {
          target: route.target,
          worktreeId: activeWorktreeId,
          worktreePath,
          connectionId: route.connectionId
        }
      } catch {
        toast.error(getFileExplorerOwnerUnresolvedMessage())
        return
      }
      // Why: resolve link targets only on explicit activation; they may be protected by macOS TCC.
      let target: UserOpenedPathStat | null = null
      try {
        target = await statUserOpenedPath(context, node.path)
      } catch {
        // Let the editor report an unresolved target instead of dead-ending the click.
      }
      if (!target?.isDirectory) {
        await openFileTab(node, preview, target?.escapesWorktree === true)
        return
      }
      if (!preview) {
        return
      }
      if (await openFolderLink(node.relativePath)) {
        asDirectoryHandle(
          model?.getItem(toWorktreeRelativePath(node.path, treeRootPath)) ?? null
        )?.expand()
        return
      }
      toast.error(
        translate(
          'auto.components.right.sidebar.useFileExplorerHandlers.32cd9fd991',
          'Cannot open symlink target'
        )
      )
    },
    [
      activeWorktreeId,
      model,
      openFileTab,
      openFolderLink,
      operationOwner,
      treeRootPath,
      worktreePath
    ]
  )

  const openNode = useCallback((node: TreeNode) => void activateNode(node, true), [activateNode])
  const pinNode = useCallback(
    (node: TreeNode) => {
      const last = lastOpenRef.current
      if (last?.worktreeId === activeWorktreeId && last.path === node.path && last.fileId) {
        appStoreActions.makePreviewFilePermanent(last.fileId)
      } else {
        void activateNode(node, false)
      }
    },
    [activateNode, activeWorktreeId]
  )

  const nodeFromFileRowEvent = useCallback(
    (event: React.MouseEvent<HTMLDivElement>): TreeNode | null => {
      // Why: modifier clicks are selection gestures the library already owns.
      if (event.ctrlKey || event.metaKey || event.shiftKey) {
        return null
      }
      const row = resolveFileTreeRowFromEvent(event.nativeEvent)
      return row && !row.isFolder ? buildNode(row.relativePath, false) : null
    },
    [buildNode]
  )

  const handleClick = useCallback(
    (event: React.MouseEvent<HTMLDivElement>) => {
      const node = nodeFromFileRowEvent(event)
      if (node) {
        openNode(node)
      }
    },
    [nodeFromFileRowEvent, openNode]
  )

  const handleDoubleClick = useCallback(
    (event: React.MouseEvent<HTMLDivElement>) => {
      const node = nodeFromFileRowEvent(event)
      if (node) {
        pinNode(node)
      }
    },
    [nodeFromFileRowEvent, pinNode]
  )

  // Why: Space activates the focused row; Enter is the rename key (old
  // explorer parity — see use-file-tree-keyboard-commands).
  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      if (event.key !== ' ' || event.shiftKey || event.metaKey || event.ctrlKey || !model) {
        return
      }
      // Why: typing spaces into the inline rename input must not open files.
      if (event.nativeEvent.composedPath()[0] instanceof HTMLInputElement) {
        return
      }
      const focusedPath = model.getFocusedPath()
      const item = focusedPath ? model.getItem(focusedPath) : null
      if (!focusedPath || !item) {
        return
      }
      event.preventDefault()
      const directory = asDirectoryHandle(item)
      if (directory) {
        directory.toggle()
        return
      }
      const node = buildNode(focusedPath, false)
      if (node) {
        openNode(node)
      }
    },
    [buildNode, model, openNode]
  )

  return { openNode, pinNode, handleClick, handleDoubleClick, handleKeyDown }
}
