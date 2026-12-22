import { showWorkspaceListThen } from '../../components/app-rail/app-rail-navigation'
import { TOGGLE_WORKSPACE_BOARD_EVENT } from '../../components/sidebar/workspace-board/surface/useWorkspaceBoardPanel'
import { useAppStore } from '../../store/index'
import { isWorkspaceBoardAvailable } from '../../../../shared/settings/workspace-board-availability'

export function createWorkspaceBoardShortcutHandler(
  claim: (openBoard: () => void) => boolean
): () => boolean {
  return () => {
    // A new profile has no board, so its (user-bound) chord falls through like any unbound key.
    if (
      useAppStore.getState().activeView === 'settings' ||
      !isWorkspaceBoardAvailable(useAppStore.getState().settings)
    ) {
      return false
    }
    return claim(() => {
      const toggleBoard = (): void => {
        window.dispatchEvent(new CustomEvent(TOGGLE_WORKSPACE_BOARD_EVENT))
      }
      if (showWorkspaceListThen(useAppStore, toggleBoard)) {
        return
      }
      useAppStore.getState().setSidebarOpen(true)
      toggleBoard()
    })
  }
}
