import { useMemo } from 'react'
import type { FileDiffOptions } from '@pierre/diffs/react'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import type { PierreDiffAnnotationData } from './pierre-diff-comment-annotations'
import { PIERRE_HIGHLIGHT_OPTIONS } from './pierre-diff-highlighter'
import {
  PIERRE_EDITOR_SURFACE_UNSAFE_CSS,
  usePierreDiffThemeType,
  usePierreSyntaxTheme
} from './pierre-diff-theme'

export type PierreDiffOptions = FileDiffOptions<PierreDiffAnnotationData, undefined>

/** The options every Orca diff shares, from the user's diff and theme settings. */
export function usePierreDiffOptions({
  sideBySide,
  canComment
}: {
  sideBySide: boolean
  canComment: boolean
}): PierreDiffOptions {
  const wordWrap = useAppStoreKey('settings', (settings) => settings?.diffWordWrap === true)
  const showWhitespace = useAppStoreKey(
    'settings',
    (settings) => settings?.diffShowWhitespace === true
  )
  const themeType = usePierreDiffThemeType()
  const theme = usePierreSyntaxTheme()
  return useMemo(
    () => ({
      ...PIERRE_HIGHLIGHT_OPTIONS,
      diffStyle: sideBySide ? 'split' : 'unified',
      themeType,
      theme,
      unsafeCSS: PIERRE_EDITOR_SURFACE_UNSAFE_CSS,
      overflow: wordWrap ? 'wrap' : 'scroll',
      lineDiffType: showWhitespace ? 'word-alt' : 'none',
      disableFileHeader: true,
      // Why: click handling lives on the renderGutterUtility slot node — the
      // library forbids combining renderGutterUtility with onGutterUtilityClick.
      enableGutterUtility: canComment
    }),
    [sideBySide, themeType, theme, wordWrap, showWhitespace, canComment]
  )
}
