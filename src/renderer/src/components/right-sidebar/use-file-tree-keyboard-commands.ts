import { useCallback } from 'react'
import type React from 'react'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { getShortcutPlatform } from '@/lib/keyboard/shortcut-platform'
import { keybindingMatchesAction } from '../../../../shared/keybindings/matching'
import { dirname } from '@/lib/path'
import { shouldShowPasteAction } from './file-explorer/panel/file-explorer-row-action-visibility'
import { normalizeTreeRelativePath } from './file-explorer-tree-relative-paths'
import type { TreeNode } from './file-explorer/tree/file-explorer-types'
import type { FileTreeModelLike } from './file-tree-model-like'
import type { FileTreeNodeCommands } from './use-file-tree-node-commands'

const ARROW_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'])

type UseFileTreeKeyboardCommandsParams = {
  model: FileTreeModelLike | null
  commands: FileTreeNodeCommands
  /** True while an inline rename/create editor owns the keyboard. */
  isRenameActive: () => boolean
}

function isComposedEditableTarget(event: React.KeyboardEvent): boolean {
  const target = event.nativeEvent.composedPath()[0]
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    (target instanceof HTMLElement && target.isContentEditable)
  )
}

/** Row index a Home/End/Page key moves to; null for other keys. */
function getJumpTargetIndex(key: string, currentIndex: number, count: number): number | null {
  const last = count - 1
  const page = Math.max(1, Math.floor(count / 10))
  switch (key) {
    case 'Home':
      return 0
    case 'End':
      return last
    case 'PageUp':
      return Math.max(0, currentIndex - page)
    case 'PageDown':
      return Math.min(last, currentIndex + page)
    default:
      return null
  }
}

/**
 * Explorer command shortcuts on the tree wrapper: rename (Enter), delete, paste, copy-path chords
 * and Home/End/Page jumps. Arrow-key focus stays native to @pierre/trees.
 */
export function useFileTreeKeyboardCommands({
  model,
  commands,
  isRenameActive
}: UseFileTreeKeyboardCommandsParams): (event: React.KeyboardEvent<HTMLDivElement>) => void {
  const keybindings = useAppStoreKey('keybindings')

  return useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      if (!model || isRenameActive() || isComposedEditableTarget(event)) {
        return
      }
      const nativeEvent = event.nativeEvent
      const unmodified = !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey

      if (unmodified && ARROW_KEYS.has(event.key)) {
        selectFocusedRow(model)
        return
      }
      const rowCount = model.getVisibleCount()
      const jumpIndex =
        unmodified && rowCount > 0
          ? getJumpTargetIndex(event.key, Math.max(0, model.getFocusedIndex()), rowCount)
          : null
      if (jumpIndex !== null) {
        event.preventDefault()
        const path = model.getVisibleRows(jumpIndex, jumpIndex)[0]?.path
        if (path) {
          model.scrollToPath(path, { focus: true, offset: 'nearest' })
          selectFocusedRow(model)
        }
        return
      }

      const focusedPath = model.getFocusedPath()
      const focusedItem = focusedPath ? model.getItem(focusedPath) : null
      const focusedNode: TreeNode | null =
        focusedPath && focusedItem
          ? commands.buildNode(focusedPath, focusedItem.isDirectory())
          : null

      if (event.key === 'Enter' && unmodified) {
        if (focusedNode) {
          event.preventDefault()
          commands.handleStartRename(focusedNode)
        }
        return
      }

      const platform = getShortcutPlatform()
      const matches = (action: Parameters<typeof keybindingMatchesAction>[0]): boolean =>
        keybindingMatchesAction(action, nativeEvent, platform, keybindings)

      if (matches('fileExplorer.delete')) {
        const nodes = commands.getCommandNodes(focusedNode)
        if (nodes.length > 0) {
          event.preventDefault()
          commands.requestDeleteAll(nodes)
        }
        return
      }

      if (shouldShowPasteAction() && matches('fileExplorer.paste')) {
        // Paste lands in the focused folder, beside the focused file, or at the root.
        const node = focusedNode ?? commands.getCommandNodes(null)[0]
        const targetDir =
          node && !node.isDirectory ? dirname(node.path) : (node ?? commands.rootNode)?.path
        if (targetDir) {
          event.preventDefault()
          commands.handlePaste(targetDir)
        }
        return
      }

      const pathKind = matches('fileExplorer.copyRelativePath')
        ? 'relative'
        : matches('fileExplorer.copyPath')
          ? 'absolute'
          : null
      if (pathKind) {
        const nodes = commands.getCommandNodes(focusedNode)
        if (nodes.length > 0) {
          event.preventDefault()
          commands.copyPaths(nodes, pathKind)
        }
      }
    },
    [commands, isRenameActive, keybindings, model]
  )
}

/** Why: the library moves focus alone, which would leave commands acting on the row left behind. */
function selectFocusedRow(model: FileTreeModelLike): void {
  const focusedPath = model.getFocusedPath()
  if (!focusedPath) {
    return
  }
  const focused = normalizeTreeRelativePath(focusedPath)
  for (const selected of model.getSelectedPaths()) {
    if (normalizeTreeRelativePath(selected) !== focused) {
      model.getItem(selected)?.deselect()
    }
  }
  const item = model.getItem(focusedPath)
  if (item && !item.isSelected()) {
    item.select()
  }
}
