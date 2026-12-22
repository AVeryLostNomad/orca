import type React from 'react'
import { dirname } from '@/lib/path'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger
} from '@/components/ui/context-menu'
import { preventSecondaryMenuSelection } from '@/components/ui/prevent-secondary-menu-selection'
import {
  FileExplorerNodeMenuItems,
  type FileExplorerMenuPrimitives
} from '../../file-explorer-node-menu-items'
import type { TreeNode } from '../tree/file-explorer-types'
import type { NameMatchRowActions } from './use-name-match-row-actions'

const noop = (): void => {}
const CONTEXT_MENU_PRIMITIVES: FileExplorerMenuPrimitives = {
  Item: ContextMenuItem,
  Separator: ContextMenuSeparator,
  Shortcut: ContextMenuShortcut,
  Sub: ContextMenuSub,
  SubTrigger: ContextMenuSubTrigger,
  SubContent: ContextMenuSubContent
}

export function NameMatchRowContextMenu({
  children,
  node,
  rowActions,
  onMenuClosed
}: {
  children: React.ReactElement
  node: TreeNode
  rowActions: NameMatchRowActions
  onMenuClosed: () => void
}): React.JSX.Element {
  return (
    <ContextMenu onOpenChange={(open) => !open && onMenuClosed()}>
      <ContextMenuTrigger asChild>{children}</ContextMenuTrigger>
      <ContextMenuContent
        className="min-w-64"
        onPointerUpCapture={preventSecondaryMenuSelection}
        onCloseAutoFocus={(event) => event.preventDefault()}
      >
        <FileExplorerNodeMenuItems
          menu={CONTEXT_MENU_PRIMITIVES}
          node={node}
          connectionId={rowActions.connectionId}
          runtimeDownloadContext={rowActions.runtimeDownloadContext}
          canOpenInOrcaBrowser={rowActions.canOpenInOrcaBrowser(node.path)}
          targetDir={dirname(node.path)}
          selectionSize={1}
          onCopyPaths={(pathKind) => rowActions.copyPaths(node, pathKind)}
          onStartNew={rowActions.startNew}
          onOpenInTerminal={noop}
          onFindInFolder={noop}
          onPaste={() => rowActions.paste(dirname(node.path))}
          rowActions={{
            isExpanded: false,
            deleteShortcutLabel: rowActions.deleteShortcutLabel,
            canCollapseFolderSubtree: false,
            canAddAsProject: false,
            onViewFile: () => rowActions.open(node, false),
            onStartRename: rowActions.startRename,
            onDuplicate: rowActions.duplicate,
            onAddFolderAsProject: noop,
            onRequestDelete: () => rowActions.requestDelete(node),
            onCollapseFolderSubtree: noop
          }}
        />
      </ContextMenuContent>
    </ContextMenu>
  )
}
