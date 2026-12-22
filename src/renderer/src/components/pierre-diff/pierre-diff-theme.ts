import type { CSSProperties } from 'react'
import { useMemo } from 'react'
import { registerCustomTheme, type ThemesType } from '@pierre/diffs'
import type { Theme } from '@pierre/highlights/core'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { useCodeEditorThemeStore } from '@/store/appearance/code-editor-theme'
import { useDocumentDarkTheme } from '@/hooks/theme/use-document-dark-theme'
import { useEditorTypography } from '@/lib/editor/appearance/use-editor-typography'
import type { PluginMonacoTheme } from '@/lib/editor/appearance/plugin-monaco-theme'
import { PIERRE_TOKEN_PREFIX } from '@/lib/editor/appearance/plugin-monaco-token-rules'
import type { EditorTypography } from '../../../../shared/editor/editor-typography'
import {
  DEFAULT_EDITOR_THEME_DARK,
  DEFAULT_EDITOR_THEME_LIGHT,
  decodeLocalEditorThemeId,
  getBundledEditorTheme,
  isLocalEditorThemeId,
  monacoThemeNameForEditorTheme
} from '@/lib/monaco-highlighting/editor-theme-catalog'
import { highlightsThemeFromTextMate } from './textmate-highlights-theme'

export type PierreDiffThemeType = 'dark' | 'light'

const DEFAULT_THEME = {
  light: DEFAULT_EDITOR_THEME_LIGHT,
  dark: DEFAULT_EDITOR_THEME_DARK
} as const

// Pierre's generated shadow-root CSS defines these after inherited host
// variables. `unsafeCSS` inserts this override after that generated theme.
export const PIERRE_EDITOR_SURFACE_UNSAFE_CSS = `
:host {
  --diffs-dark-bg: var(--code-editor-background, var(--editor-surface));
  --diffs-light-bg: var(--code-editor-background, var(--editor-surface));
}
/* Monaco draws the editable rows; its columns ignore the page's letter spacing. */
[data-line] {
  font-weight: var(--orca-diff-font-weight, normal);
  letter-spacing: normal;
}
`

/** The diff's own background, behind rows Pierre has not drawn yet. */
export const PIERRE_DIFF_SURFACE_CLASS = 'bg-[var(--code-editor-background,var(--editor-surface))]'

const registeredPierreThemes = new Set<string>()

function registerPierreTheme(name: string, load: () => Promise<Theme>): string {
  if (!registeredPierreThemes.has(name)) {
    registeredPierreThemes.add(name)
    registerCustomTheme(name, load, 'zed')
  }
  return name
}

async function loadDefaultTheme(kind: PierreDiffThemeType): Promise<Theme> {
  const theme = await (kind === 'dark'
    ? import('@pierre/highlights/themes/dark-plus')
    : import('@pierre/highlights/themes/light-plus'))
  return theme.default
}

async function loadLocalTheme(id: string, kind: PierreDiffThemeType): Promise<Theme> {
  try {
    const localId = decodeLocalEditorThemeId(id)
    if (!localId) {
      throw new Error(`Malformed local editor theme id: ${id}`)
    }
    const theme = await window.api.editorThemes.read(localId)
    return highlightsThemeFromTextMate({
      name: localId.label,
      type: theme.type,
      colors: theme.colors ?? {},
      tokenColors: theme.tokenColors ?? []
    })
  } catch {
    // Theme uninstalled since selection: Monaco falls back to its bundled default too.
    return loadDefaultTheme(kind)
  }
}

/** A plugin (or followed app) theme over VS Code's default, since it may set only UI colors. */
async function loadPluginTheme({ name, data }: PluginMonacoTheme): Promise<Theme> {
  const kind = data.base === 'vs' ? 'light' : 'dark'
  const base = await loadDefaultTheme(kind)
  return highlightsThemeFromTextMate(
    {
      name,
      type: kind,
      colors: data.colors,
      tokenColors: data.rules
        .filter((rule) => !rule.token.startsWith(PIERRE_TOKEN_PREFIX))
        .map(({ token, foreground, fontStyle }) => ({
          scope: token,
          settings: { foreground, fontStyle }
        }))
    },
    base.style.syntax
  )
}

/** The name Pierre resolves for the theme the Monaco editors use in this mode. */
function pierreThemeName(
  choice: string | undefined | null,
  kind: PierreDiffThemeType,
  pluginTheme: PluginMonacoTheme | null
): string {
  if (choice === 'light' || choice === 'dark') {
    return DEFAULT_THEME[choice]
  }
  if (choice && isLocalEditorThemeId(choice)) {
    return registerPierreTheme(monacoThemeNameForEditorTheme(choice), () =>
      loadLocalTheme(choice, kind)
    )
  }
  if (choice && getBundledEditorTheme(choice)) {
    return choice
  }
  // Why: an unknown id (removed bundled theme) must not reach Pierre's
  // resolver, which would reject the whole render. As in the editors, only a
  // profile that has the setting follows the plugin or app theme.
  return pluginTheme && choice !== undefined
    ? registerPierreTheme(pluginTheme.name, () => loadPluginTheme(pluginTheme))
    : DEFAULT_THEME[kind]
}

/** Dual syntax-theme names for FileDiffOptions.theme — follows the editor theme. */
export function usePierreSyntaxTheme(): ThemesType {
  const light = useAppStoreKey('settings', (settings) => settings?.editorThemeLight)
  const dark = useAppStoreKey('settings', (settings) => settings?.editorThemeDark)
  const pluginTheme = useCodeEditorThemeStore((state) => state.monaco)
  return useMemo(
    () => ({
      light: pierreThemeName(light, 'light', pluginTheme),
      dark: pierreThemeName(dark, 'dark', pluginTheme)
    }),
    [light, dark, pluginTheme]
  )
}

/** The mode code surfaces are painted in; an editor theme chosen apart from the app can differ from it. */
export function usePierreDiffThemeType(): PierreDiffThemeType {
  const editorBase = useCodeEditorThemeStore((state) => state.override?.base)
  const documentDark = useDocumentDarkTheme()
  return editorBase ?? (documentDark ? 'dark' : 'light')
}

/** Rows need a fixed height even when the setting leaves spacing automatic. */
export function pierreDiffLineHeight(typography: EditorTypography): number {
  return typography.lineHeight || Math.round(typography.fontSize * 1.5)
}

/** Host-element CSS variables for the diff's font metrics. */
export function usePierreDiffStyleVars(): CSSProperties {
  const typography = useEditorTypography('diff')
  return {
    '--diffs-font-family': typography.cssFontFamily,
    '--diffs-font-size': `${typography.fontSize}px`,
    '--diffs-line-height': `${pierreDiffLineHeight(typography)}px`,
    '--diffs-font-features': typography.fontLigatures ? 'normal' : '"liga" 0, "calt" 0',
    '--orca-diff-font-weight': typography.fontWeight
  } as CSSProperties
}
