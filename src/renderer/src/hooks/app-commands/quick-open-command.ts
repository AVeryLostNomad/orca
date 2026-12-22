import type { AppState } from '../../store/types'
import { parseCommandBarMode } from '@/components/cmd-j/command-bar-mode'

/** Quick Open is the command bar's file mode. */
export function toggleQuickOpenFromShortcut(
  state: Pick<
    AppState,
    | 'activeModal'
    | 'modalData'
    | 'activeView'
    | 'activeWorktreeId'
    | 'settingsOpen'
    | 'openModal'
    | 'closeModal'
  >
): void {
  if (
    state.activeModal === 'worktree-palette' &&
    parseCommandBarMode(state.modalData) === 'files'
  ) {
    state.closeModal()
    return
  }
  if (state.activeView === 'terminal' && state.activeWorktreeId !== null && !state.settingsOpen) {
    state.openModal('worktree-palette', { paletteMode: 'files' })
  }
}
