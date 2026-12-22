import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import { toast } from 'sonner'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { translate } from '@/i18n/i18n'
import { addAppKeyListener, removeAppKeyListener } from '@/lib/keyboard/app-keyboard-router'
import { getShortcutPlatform } from '@/lib/keyboard/shortcut-platform'
import { isEditableTarget } from '@/lib/text-input/focus/editable-target'
import { readIpcErrorDetail } from '@/runtime/errors/ipc-error'
import { keybindingMatchesAction } from '../../../../shared/keybindings/matching'
import {
  fileExplorerHasRedo,
  fileExplorerHasUndo,
  redoFileExplorer,
  undoFileExplorer
} from './file-explorer/mutations/fileExplorerUndoRedo'
import { tryHandleFileExplorerDotfilesShortcut } from './file-explorer/selection/file-explorer-dotfiles-shortcut'
import {
  tryHandleFileExplorerFindShortcut,
  tryHandleFileExplorerSearchShortcut,
  type OpenExplorerSearchOptions
} from './file-explorer/selection/file-explorer-search-shortcut'

function runHistory(run: Promise<boolean>): void {
  void run.catch((err: unknown) => {
    toast.error(
      readIpcErrorDetail(err) ??
        translate(
          'auto.components.right.sidebar.useFileExplorerKeys.8adb953095',
          'Operation failed'
        )
    )
  })
}

/**
 * Shortcuts that work anywhere in the Files panel, not only on a focused row: find, dotfiles,
 * undo/redo and type-to-search. Row commands live in use-file-tree-keyboard-commands.
 */
export function useFileExplorerShellShortcuts({
  containerRef,
  activeWorktreeId,
  panelShown,
  searchActive,
  isRenameActive,
  onOpenSearch
}: {
  containerRef: RefObject<HTMLDivElement | null>
  activeWorktreeId: string | null
  panelShown: boolean
  /** Search results cover the tree and own their keys. */
  searchActive: boolean
  isRenameActive: () => boolean
  onOpenSearch: (options?: OpenExplorerSearchOptions) => void
}): void {
  const keybindings = useAppStoreKey('keybindings')
  const isRenameActiveRef = useRef(isRenameActive)
  useLayoutEffect(() => {
    isRenameActiveRef.current = isRenameActive
  })

  useEffect(() => {
    if (!panelShown) {
      return
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (isRenameActiveRef.current()) {
        return
      }
      const platform = getShortcutPlatform()
      if (
        tryHandleFileExplorerFindShortcut({
          event,
          platform,
          keybindings,
          containerRef,
          onOpenSearch
        })
      ) {
        return
      }
      const { target } = event
      if (
        searchActive ||
        isEditableTarget(target) ||
        (target instanceof Element && target.closest('[data-ignore-file-explorer-keys="true"]')) ||
        !containerRef.current?.contains(document.activeElement)
      ) {
        return
      }
      if (
        tryHandleFileExplorerDotfilesShortcut({
          event,
          platform,
          keybindings,
          activeWorktreeId,
          containerRef
        })
      ) {
        return
      }
      if (
        keybindingMatchesAction('fileExplorer.redo', event, platform, keybindings) &&
        fileExplorerHasRedo()
      ) {
        event.preventDefault()
        runHistory(redoFileExplorer())
        return
      }
      if (
        keybindingMatchesAction('fileExplorer.undo', event, platform, keybindings) &&
        fileExplorerHasUndo()
      ) {
        event.preventDefault()
        runHistory(undoFileExplorer())
        return
      }
      tryHandleFileExplorerSearchShortcut(event, onOpenSearch)
    }
    addAppKeyListener('keydown', onKeyDown)
    return () => removeAppKeyListener('keydown', onKeyDown)
  }, [activeWorktreeId, containerRef, keybindings, onOpenSearch, panelShown, searchActive])
}
