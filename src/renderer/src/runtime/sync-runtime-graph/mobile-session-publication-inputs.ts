// What every workspace's session.tabs inputs share: open-file indexes, document versions, theme.

import type { AppState } from '@/store/types'
import { getSystemPrefersDark } from '@/lib/terminal/appearance/terminal-theme'
import { EMPTY_BROWSER_TABS_BY_WORKTREE } from './graph-state'
import { getMobileTerminalTheme } from './mobile-terminal-theme'
import { excludeCrossPlacedEditorFiles, getOpenFileIndexes } from './mobile-session-inputs'
import type { MobileSessionPublicationInputs } from './types'
import { getWorkingDocumentVersionByFileId } from './working-document-versions'

export function mobileSessionPublicationInputs(
  state: AppState,
  systemPrefersDark = getSystemPrefersDark()
): MobileSessionPublicationInputs & {
  openFileIndexes: ReturnType<typeof excludeCrossPlacedEditorFiles>
} {
  const browserTabsByWorktree = state.browserTabsByWorktree ?? EMPTY_BROWSER_TABS_BY_WORKTREE
  return {
    browserTabsByWorktree,
    openFileIndexes: excludeCrossPlacedEditorFiles(
      getOpenFileIndexes(state.openFiles),
      state.unifiedTabsByWorktree
    ),
    workingDocumentVersionByFileId: getWorkingDocumentVersionByFileId(state),
    generatedTitlesEnabled: state.settings?.tabAutoGenerateTitle === true,
    terminalTheme: getMobileTerminalTheme(state, systemPrefersDark)
  }
}
