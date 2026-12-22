import type { AppState } from '@/store/types'
import type { OpenFile } from '@/store/slices/editor/types/open-file'
import { detectLanguage } from '../../../../../../shared/editor-language/editor-language-detect'
import {
  getDefaultMarkdownViewMode,
  getEditorViewLanguage,
  getMarkdownViewModes
} from '../../view-mode/markdown-preview-controls'

/** Exclude rich, notebook, CSV and preview views that do not directly edit the shared model. */
export function isCodeViewTab(
  state: Pick<AppState, 'editorViewMode' | 'markdownViewMode' | 'settings'>,
  file: OpenFile
): boolean {
  // Changes uses a separate diff model.
  if (file.mode !== 'edit' || state.editorViewMode?.[file.id] === 'changes') {
    return false
  }
  // Read-only tabs always render raw Monaco source, regardless of type.
  if (file.readOnly === true) {
    return true
  }
  const target = {
    language: getEditorViewLanguage(file.filePath, detectLanguage(file.filePath)),
    mode: file.mode
  }
  const views = getMarkdownViewModes(target)
  const stored = state.markdownViewMode?.[file.id]
  const view =
    stored !== undefined && views.includes(stored)
      ? stored
      : getDefaultMarkdownViewMode(target, state.settings?.markdownDefaultViewMode)
  return views.length === 0 || view === 'source'
}
