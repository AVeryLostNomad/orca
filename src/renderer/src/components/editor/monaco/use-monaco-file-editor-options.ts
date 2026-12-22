import { useMemo } from 'react'
import type { MonacoTypographyOptions } from '@/lib/editor/appearance/editor-typography'
import { MAX_TOKENIZATION_LINE_LENGTH } from '@/lib/monaco-languages/monarch-embed-entry-budget'
import { PLUGIN_SYNTAX_EDITOR_OPTIONS } from '@/lib/monaco-languages/plugin-syntax-editor-options'
import { buildEditorUnicodeHighlightOptions } from './editor-unicode-highlight-options'
import { buildFileEditorWordWrapOptions } from './file-editor-word-wrap-options'
import { monacoFindOptions } from './monaco-find-options'
import { MONACO_TOP_PADDING } from './monaco-surface-insets'

export function useMonacoFileEditorOptions({
  autoHeight,
  autoHeightUsesInternalScroll,
  editorWordWrap,
  language,
  minimapEnabled,
  readOnly,
  selectionClipboard,
  typographyOptions
}: {
  autoHeight: boolean
  autoHeightUsesInternalScroll: boolean
  editorWordWrap: boolean | undefined
  language: string
  minimapEnabled: boolean
  readOnly: boolean
  selectionClipboard: boolean
  typographyOptions: MonacoTypographyOptions
}) {
  // Memoize options so @monaco-editor/react does not call editor.updateOptions() on every keystroke.
  return useMemo(
    () => ({
      dropIntoEditor: { enabled: false },
      // This global option also affects diff and Peek; it is defense in depth, not protection from Monarch embedding recursion below the cap.
      maxTokenizationLineLength: MAX_TOKENIZATION_LINE_LENGTH,
      // Monaco 0.55 forcibly disables diff sub-editor minimaps; only file editors honor this setting.
      minimap: { enabled: minimapEnabled },
      scrollBeyondLastLine: false,
      ...PLUGIN_SYNTAX_EDITOR_OPTIONS,
      ...buildFileEditorWordWrapOptions(editorWordWrap),
      ...typographyOptions,
      lineNumbers: 'on' as const,
      // Why: room for the Git change bar between line numbers and folding chevrons.
      lineDecorationsWidth: 14,
      // Why: LSP semantic tokens colorize only when the editor opts in;
      // converted themes carry synthesized semantic token rules.
      'semanticHighlighting.enabled': true,
      renderLineHighlight: 'line' as const,
      automaticLayout: true,
      unicodeHighlight: buildEditorUnicodeHighlightOptions(language),
      tabSize: 2,
      readOnly,
      linkedEditing: !readOnly,
      scrollbar: autoHeight
        ? {
            vertical: autoHeightUsesInternalScroll ? ('auto' as const) : ('hidden' as const),
            handleMouseWheel: autoHeightUsesInternalScroll
          }
        : undefined,
      smoothScrolling: true,
      cursorSmoothCaretAnimation: 'off' as const,
      padding: autoHeight ? { top: 0 } : MONACO_TOP_PADDING,
      find: monacoFindOptions,
      // Monaco owns rendered lines, so its selection clipboard must enforce the app opt-out independently of the global DOM hook.
      selectionClipboard
    }),
    [
      autoHeight,
      autoHeightUsesInternalScroll,
      editorWordWrap,
      language,
      minimapEnabled,
      readOnly,
      selectionClipboard,
      typographyOptions
    ]
  )
}
