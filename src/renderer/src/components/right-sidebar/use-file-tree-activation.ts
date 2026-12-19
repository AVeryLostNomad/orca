import { useCallback } from 'react'
import type React from 'react'
import { toast } from 'sonner'
import { useAppStore } from '@/store'
import { detectLanguage } from '@/lib/language-detect'
import { basename } from '@/lib/path'
import { runtimeTargetEnvironmentId } from '@/runtime/runtime-client-target'
import { statUserOpenedPath, type UserOpenedPathStat } from '@/lib/user-opened-local-path'
import type { RuntimeFileOperationArgs } from '@/runtime/runtime-file-client-types'
import { translate } from '@/i18n/i18n'
import type { FileExplorerOperationOwner } from './file-explorer-types'
import { getFileExplorerFolderLinks, isOutsideProjectEntry } from './file-explorer-folder-links'
import {
  getFileExplorerOwnerUnresolvedMessage,
  requireMatchingFileExplorerOperationRoute
} from './file-explorer-operation-owner'
import {
  normalizeTreeRelativePath,
  toWorktreeRelativePath,
  treePathToAbsolute
} from './file-explorer-tree-relative-paths'
import type { FileTreeModelLike } from './use-file-explorer-tree-model'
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
  /** Directory tree paths are relative to; defaults to the worktree. */
  treeRootPath?: string | null
  operationOwner: FileExplorerOperationOwner | undefined
  openFolderLink: (relativePath: string) => Promise<boolean>
}

type UseFileTreeActivationResult = {
  /** Opens a tree-model file row: a preview tab, or a symlinked folder expanded in place. */
  activateFile: (treePath: string) => void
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
  treeRootPath = worktreePath,
  operationOwner,
  openFolderLink
}: UseFileTreeActivationParams): UseFileTreeActivationResult {
  const openFile = useAppStore((s) => s.openFile)
  const makePreviewFilePermanent = useAppStore((s) => s.makePreviewFilePermanent)

  // Why: with an embedded VS Code tab open for this worktree, file activation
  // hands off to that editor; Monaco stays the fallback if the handoff fails.
  const openInCodeServerTab = useCallback(
    async (absolutePath: string): Promise<boolean> => {
      const state = useAppStore.getState()
      if (!activeWorktreeId || state.codeServerStatus !== 'ready') {
        return false
      }
      const tab = (state.codeServerTabsByWorktree[activeWorktreeId] ?? [])[0]
      // Why: guard the preload surface — a stale preload (dev HMR) must fall
      // back to Monaco instead of throwing away the click.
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

  const openFilePreview = useCallback(
    (treePath: string, escapesWorktree = false) => {
      if (!activeWorktreeId || !worktreePath || !treeRootPath) {
        return
      }
      let runtimeEnvironmentId: string | null
      try {
        const route = requireMatchingFileExplorerOperationRoute(activeWorktreeId, operationOwner)
        runtimeEnvironmentId = runtimeTargetEnvironmentId(route.target)
      } catch {
        toast.error(getFileExplorerOwnerUnresolvedMessage())
        return
      }
      const absolutePath = treePathToAbsolute(treeRootPath, treePath)
      const relative = toWorktreeRelativePath(absolutePath, worktreePath)
      const language = detectLanguage(basename(normalizeTreeRelativePath(treePath)))
      // Why: files reached through a link out of the project open by absolute path to keep user-named access.
      const outsideProject =
        escapesWorktree ||
        isOutsideProjectEntry(getFileExplorerFolderLinks(activeWorktreeId, worktreePath), relative)
      const openInMonaco = (): void => {
        openFile(
          {
            filePath: absolutePath,
            relativePath: outsideProject ? absolutePath : relative,
            worktreeId: activeWorktreeId,
            runtimeEnvironmentId: runtimeEnvironmentId ?? undefined,
            language,
            mode: 'edit'
          },
          {
            preview: true,
            // Why: activating an Explorer file is a focus handoff even if the
            // rich editor finishes mounting after the row receives browser focus.
            focusEditor: true,
            // Why: explicit explorer opens must not inherit the active runtime;
            // "no runtime owner" is encoded via fallback suppression.
            suppressActiveRuntimeFallback: runtimeEnvironmentId === null
          }
        )
      }
      // Why: markdown stays in Orca's own viewer even when a VS Code tab is open.
      if (language === 'markdown') {
        openInMonaco()
        return
      }
      void openInCodeServerTab(absolutePath).then((opened) => {
        if (!opened) {
          openInMonaco()
        }
      })
    },
    [activeWorktreeId, openFile, openInCodeServerTab, operationOwner, treeRootPath, worktreePath]
  )

  const activateFile = useCallback(
    (treePath: string) => {
      if (!activeWorktreeId || !worktreePath || !treeRootPath) {
        return
      }
      const absolutePath = treePathToAbsolute(treeRootPath, treePath)
      const relative = toWorktreeRelativePath(absolutePath, worktreePath)
      if (!getFileExplorerFolderLinks(activeWorktreeId, worktreePath).symlinks.has(relative)) {
        openFilePreview(treePath)
        return
      }
      let context: RuntimeFileOperationArgs
      try {
        const route = requireMatchingFileExplorerOperationRoute(activeWorktreeId, operationOwner)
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
      void (async () => {
        let target: UserOpenedPathStat | null = null
        try {
          target = await statUserOpenedPath(context, absolutePath)
        } catch {
          // Let the editor report an unresolved target instead of dead-ending the click.
        }
        if (!target?.isDirectory) {
          openFilePreview(treePath, target?.escapesWorktree === true)
          return
        }
        if (await openFolderLink(relative)) {
          asDirectoryHandle(model?.getItem(normalizeTreeRelativePath(treePath)) ?? null)?.expand()
          return
        }
        toast.error(
          translate(
            'auto.components.right.sidebar.useFileExplorerHandlers.32cd9fd991',
            'Cannot open symlink target'
          )
        )
      })()
    },
    [
      activeWorktreeId,
      model,
      openFilePreview,
      openFolderLink,
      operationOwner,
      treeRootPath,
      worktreePath
    ]
  )

  const handleClick = useCallback(
    (event: React.MouseEvent<HTMLDivElement>) => {
      // Why: modifier clicks are selection gestures the library already owns.
      if (event.ctrlKey || event.metaKey || event.shiftKey) {
        return
      }
      const row = resolveFileTreeRowFromEvent(event.nativeEvent)
      if (row && !row.isFolder) {
        activateFile(row.relativePath)
      }
    },
    [activateFile]
  )

  const handleDoubleClick = useCallback(
    (event: React.MouseEvent<HTMLDivElement>) => {
      const row = resolveFileTreeRowFromEvent(event.nativeEvent)
      if (row && !row.isFolder && treeRootPath) {
        makePreviewFilePermanent(treePathToAbsolute(treeRootPath, row.relativePath))
      }
    },
    [makePreviewFilePermanent, treeRootPath]
  )

  // Why: Space activates the focused row; Enter is the rename key (old
  // explorer parity — see use-file-tree-keyboard-commands).
  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      if (event.key !== ' ' || event.shiftKey || event.metaKey || event.ctrlKey || !model) {
        return
      }
      // Why: typing spaces into the inline rename input must not open files.
      const composedTarget = event.nativeEvent.composedPath()[0]
      if (composedTarget instanceof HTMLInputElement) {
        return
      }
      const focusedPath = model.getFocusedPath()
      if (!focusedPath) {
        return
      }
      const item = model.getItem(focusedPath)
      if (item && !item.isDirectory()) {
        event.preventDefault()
        activateFile(focusedPath)
      }
    },
    [activateFile, model]
  )

  return { activateFile, handleClick, handleDoubleClick, handleKeyDown }
}
