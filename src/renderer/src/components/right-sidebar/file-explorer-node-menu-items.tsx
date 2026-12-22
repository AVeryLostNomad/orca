import React, { useCallback } from 'react'
import {
  ClipboardPaste,
  Copy,
  Download,
  ExternalLink,
  Eye,
  File,
  FilePlus,
  Files,
  FolderPlus,
  Globe,
  ListCollapse,
  Pencil,
  Search,
  SquareTerminal,
  Trash2
} from 'lucide-react'
import { toast } from 'sonner'
import { workspaceOwnerKeys } from '@/lib/workspace/ownership/worktree-runtime-owner-state'
import { useAppStoreFields, useAppStoreKey } from '@/store/use-app-store-keys'
import { appStoreActions } from '@/store/actions'
import { useShortcutLabel } from '@/lib/keyboard/useShortcutLabel'
import { detectLanguage } from '../../../../shared/editor-language/editor-language-detect'
import { openFileInBrowserTab } from '@/lib/browser/documents/file-preview'
import { useTranslate } from '@/i18n/use-translate'
import type { RuntimeFileOperationArgs } from '@/runtime/files/runtime-file-client-types'
import { LocalOnlyMenuHint } from '@/components/ui/local-only-menu-hint'
import {
  getRevealInFileManagerLabel,
  getWorkspaceFileRevealOwner,
  revealInFileManager
} from '@/lib/files/os-open/reveal-in-file-manager'
import { isRevealOrEditorOpenBlocked } from '@/lib/files/os-open/local-path-open-guard'
import { runtimeEnvironmentIdOrLocalUnlessTwin } from '@/lib/workspace/ownership/worktree-runtime-owner'
import {
  OpenInContextSubmenu,
  type OpenInSubmenuPrimitives
} from '../file-actions/OpenInContextSubmenu'
import { fileExplorerOwnerReadOnly, type TreeNode } from './file-explorer/tree/file-explorer-types'
import {
  shouldShowCollapseFolderAction,
  shouldShowCopyFileAction,
  shouldShowFindInFolderAction,
  shouldShowOpenInTerminalAction,
  shouldShowPasteAction,
  shouldShowRemoteDownloadAction,
  shouldShowViewFileAction
} from './file-explorer/panel/file-explorer-row-action-visibility'
import {
  copyFileToOsClipboard,
  downloadRemoteFile
} from './file-explorer/panel/file-explorer-row-file-transfer'
import { useClipboardHasCopiedFiles } from './use-clipboard-has-copied-files'
import { fileExplorerNodeTabRelativePath } from './file-explorer-folder-links'

const isMac = navigator.userAgent.includes('Mac')

/**
 * Menu primitive slots so the same items render inside a Radix ContextMenu
 * (search result rows) or a DropdownMenu (the @pierre/trees pane).
 */
export type FileExplorerMenuPrimitives = Omit<OpenInSubmenuPrimitives, 'Item'> & {
  Item: React.ComponentType<{
    onSelect?: (event: Event) => void
    disabled?: boolean
    variant?: 'default' | 'destructive'
    children?: React.ReactNode
  }>
  Shortcut: React.ComponentType<{ children?: React.ReactNode }>
}

/** Actions that only make sense on an entry row, not on the workspace root itself. */
export type FileExplorerRowMenuActions = {
  isExpanded: boolean
  deleteShortcutLabel: string
  canCollapseFolderSubtree: boolean
  canAddAsProject: boolean
  onViewFile: () => void
  onStartRename: (node: TreeNode) => void
  onDuplicate: (node: TreeNode) => void
  onAddFolderAsProject: () => void
  onRequestDelete: () => void
  onCollapseFolderSubtree: () => void
}

export type FileExplorerNodeMenuItemsProps = {
  menu: FileExplorerMenuPrimitives
  node: TreeNode
  connectionId?: string | null
  runtimeDownloadContext?: RuntimeFileOperationArgs | null
  canOpenInOrcaBrowser: boolean
  /** Absolute directory New File / New Folder / Paste target. */
  targetDir: string
  selectionSize: number
  onCopyPaths: (pathKind: 'absolute' | 'relative') => void
  onStartNew: (type: 'file' | 'folder', parentAbsoluteDir: string) => void
  onOpenInTerminal: () => void
  onFindInFolder: () => void
  onPaste: () => void
  /** Null for the empty-area menu, which acts on the workspace root folder. */
  rowActions: FileExplorerRowMenuActions | null
}

export function FileExplorerNodeMenuItems({
  menu,
  node,
  connectionId,
  runtimeDownloadContext,
  canOpenInOrcaBrowser,
  targetDir,
  selectionSize,
  onCopyPaths,
  onStartNew,
  onOpenInTerminal,
  onFindInFolder,
  onPaste,
  rowActions
}: FileExplorerNodeMenuItemsProps): React.JSX.Element {
  const { Item, Separator, Shortcut } = menu
  const t = useTranslate()
  const activeWorktreeId = useAppStoreKey('activeWorktreeId')
  const copyPathShortcutLabel = useShortcutLabel('fileExplorer.copyPath')
  const copyRelativePathShortcutLabel = useShortcutLabel('fileExplorer.copyRelativePath')
  const findInFolderShortcutLabel = useShortcutLabel('sidebar.search.toggle')
  const showRemoteDownloadAction = shouldShowRemoteDownloadAction(
    node,
    connectionId,
    runtimeDownloadContext
  )
  const showCopyFileAction =
    rowActions !== null && shouldShowCopyFileAction(node, connectionId, selectionSize)
  const showPasteAction = shouldShowPasteAction()
  const clipboardHasCopiedFiles = useClipboardHasCopiedFiles()
  const pasteShortcutLabel = useShortcutLabel('fileExplorer.paste')
  const revealOwner = useAppStoreFields(workspaceOwnerKeys, (s) =>
    getWorkspaceFileRevealOwner(s, s.activeWorktreeId, {
      connectionId,
      runtimeEnvironmentId: runtimeEnvironmentIdOrLocalUnlessTwin(s, s.activeWorktreeId)
    })
  )
  const revealBlocked = isRevealOrEditorOpenBlocked(revealOwner)
  // Why: only opened files save outside projects; main refuses tree edits under an outside folder link.
  const writesBlocked =
    node.outsideProject === true || fileExplorerOwnerReadOnly(node.operationOwner)
  const handleOpenInOrcaBrowser = useCallback(() => {
    if (!activeWorktreeId) {
      return
    }
    const result = openFileInBrowserTab({ filePath: node.path, worktreeId: activeWorktreeId })
    if (result.status === 'unsupported') {
      toast.error(result.message)
    }
  }, [activeWorktreeId, node.path])
  const handleDownload = useCallback(() => {
    // The runtime serves the bytes; a bare SSH connection id no longer has a route.
    const downloadTarget = runtimeDownloadContext ?? connectionId
    if (!downloadTarget) {
      return
    }
    void downloadRemoteFile(node, downloadTarget)
  }, [connectionId, node, runtimeDownloadContext])
  const handleCopyFile = useCallback(() => {
    void copyFileToOsClipboard(node, connectionId)
  }, [connectionId, node])

  return (
    <>
      <Item disabled={writesBlocked} onSelect={() => onStartNew('file', targetDir)}>
        <FilePlus />
        {t('auto.components.right.sidebar.FileExplorerRow.37c875d827', 'New File')}
      </Item>
      <Item disabled={writesBlocked} onSelect={() => onStartNew('folder', targetDir)}>
        <FolderPlus />
        {t('auto.components.right.sidebar.FileExplorerRow.f61af83316', 'New Folder')}
      </Item>
      <Separator />
      {showCopyFileAction && (
        <Item onSelect={handleCopyFile}>
          <Copy />
          {t('auto.components.right.sidebar.FileExplorerRow.98a79948b3', 'Copy')}
        </Item>
      )}
      {showPasteAction && (
        <Item disabled={writesBlocked || !clipboardHasCopiedFiles} onSelect={onPaste}>
          <ClipboardPaste />
          {t('auto.components.right.sidebar.FileExplorerRow.paste', 'Paste')}
          {pasteShortcutLabel !== 'Unassigned' ? <Shortcut>{pasteShortcutLabel}</Shortcut> : null}
        </Item>
      )}
      <Item onSelect={() => onCopyPaths('absolute')}>
        <Copy />
        {selectionSize > 1
          ? t('auto.components.right.sidebar.FileExplorerRow.f9d7ca753d', 'Copy Paths')
          : t('auto.components.right.sidebar.FileExplorerRow.b5d436aa30', 'Copy Path')}
        {copyPathShortcutLabel !== 'Unassigned' ? (
          <Shortcut>{copyPathShortcutLabel}</Shortcut>
        ) : null}
      </Item>
      <Item onSelect={() => onCopyPaths('relative')}>
        <Copy />
        {selectionSize > 1
          ? t('auto.components.right.sidebar.FileExplorerRow.42e10cbf57', 'Copy Relative Paths')
          : t('auto.components.right.sidebar.FileExplorerRow.66a29dde82', 'Copy Relative Path')}
        {copyRelativePathShortcutLabel !== 'Unassigned' ? (
          <Shortcut>{copyRelativePathShortcutLabel}</Shortcut>
        ) : null}
      </Item>
      {rowActions && !node.isDirectory && (
        <Item disabled={writesBlocked} onSelect={() => rowActions.onDuplicate(node)}>
          <Files />
          {t('auto.components.right.sidebar.FileExplorerRow.0fec99bfd7', 'Duplicate')}
        </Item>
      )}
      {rowActions?.canAddAsProject && (
        <Item onSelect={rowActions.onAddFolderAsProject}>
          <FolderPlus />
          {t('auto.components.right.sidebar.FileExplorerRow.1bb9be455c', 'Add as Project...')}
        </Item>
      )}
      {shouldShowOpenInTerminalAction(node) && (
        <Item onSelect={onOpenInTerminal}>
          <SquareTerminal />
          {t('auto.components.right.sidebar.FileExplorerRow.e887fa4b2e', 'Open in Terminal')}
        </Item>
      )}
      {rowActions && shouldShowViewFileAction(node) && (
        <Item onSelect={rowActions.onViewFile}>
          <File />
          {t('auto.components.right.sidebar.FileExplorerRow.1d8e182c32', 'View File')}
        </Item>
      )}
      {!node.isDirectory && activeWorktreeId && canOpenInOrcaBrowser && (
        <Item onSelect={handleOpenInOrcaBrowser}>
          <Globe />
          {t('auto.components.right.sidebar.FileExplorerRow.dd112c81d2', 'Open in Orca Browser')}
        </Item>
      )}
      {!node.isDirectory && activeWorktreeId && detectLanguage(node.path) === 'markdown' && (
        <Item
          onSelect={() =>
            appStoreActions.openMarkdownPreview({
              filePath: node.path,
              relativePath: fileExplorerNodeTabRelativePath(node),
              worktreeId: activeWorktreeId,
              language: 'markdown'
            })
          }
        >
          <Eye />
          {t('auto.components.right.sidebar.FileExplorerRow.d87a4c42e1', 'Open Markdown Preview')}
        </Item>
      )}
      {showRemoteDownloadAction && (
        <Item onSelect={handleDownload}>
          <Download />
          {t('auto.components.right.sidebar.FileExplorerRow.c2112579f6', 'Download')}
        </Item>
      )}
      {rowActions?.canCollapseFolderSubtree &&
        shouldShowCollapseFolderAction(node, rowActions.isExpanded) && (
          <Item onSelect={rowActions.onCollapseFolderSubtree}>
            <ListCollapse />
            {t('auto.components.right.sidebar.FileExplorerRow.d6a25618aa', 'Collapse Folder')}
          </Item>
        )}
      {shouldShowFindInFolderAction(node) && (
        <Item onSelect={onFindInFolder}>
          <Search />
          {t('auto.components.right.sidebar.FileExplorerRow.0df0e5abac', 'Find in Folder')}
          {findInFolderShortcutLabel !== 'Unassigned' ? (
            <Shortcut>{findInFolderShortcutLabel}</Shortcut>
          ) : null}
        </Item>
      )}
      <OpenInContextSubmenu
        menu={menu}
        path={node.path}
        workspaceId={activeWorktreeId}
        owner={revealOwner}
      />
      <Item
        disabled={revealBlocked}
        onSelect={() => void revealInFileManager(node.path, revealOwner)}
      >
        <ExternalLink />
        {getRevealInFileManagerLabel(t)}
        {revealBlocked ? <LocalOnlyMenuHint /> : null}
      </Item>
      {rowActions && (
        <>
          <Separator />
          <Item disabled={writesBlocked} onSelect={() => rowActions.onStartRename(node)}>
            <Pencil />
            {t('auto.components.right.sidebar.FileExplorerRow.fc747429bf', 'Rename')}
            <Shortcut>
              {isMac ? '↩' : t('auto.components.right.sidebar.FileExplorerRow.a06551beee', 'Enter')}
            </Shortcut>
          </Item>
          <Item
            variant="destructive"
            disabled={writesBlocked}
            onSelect={rowActions.onRequestDelete}
          >
            <Trash2 />
            {t('auto.components.right.sidebar.FileExplorerRow.addc01145f', 'Delete')}
            <Shortcut>{rowActions.deleteShortcutLabel}</Shortcut>
          </Item>
        </>
      )}
    </>
  )
}
