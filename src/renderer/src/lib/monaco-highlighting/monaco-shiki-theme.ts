import type * as Monaco from 'monaco-editor'
import type { ThemeRegistrationResolved } from '@shikijs/core'
import { getForcedColorsPalette } from '@/hooks/theme/use-forced-colors-palette'
import { pluginMonacoTokenRules } from '@/lib/editor/appearance/plugin-monaco-token-rules'
import { getShikiHighlighter } from './shiki-highlighter'
import { synthesizeSemanticTokenThemeRules } from './semantic-token-theme-rules'

type MonacoModule = typeof Monaco

// Shared state read by every shiki tokens provider: the active theme's color
// map plus a reverse color→scope index. Providers emit, for each token, a
// TextMate scope from the *converted theme's own rules* that resolves to the
// token's exact color — routing full scope-stack fidelity through Monaco's
// single-scope theme matching.
export type MonacoShikiThemeApplication = {
  colorMap: string[]
  scopeByColorStyle: Map<string, string>
}

const currentApplication: MonacoShikiThemeApplication = {
  colorMap: [],
  scopeByColorStyle: new Map()
}

export function getMonacoShikiThemeApplication(): MonacoShikiThemeApplication {
  return currentApplication
}

export function normalizeThemeColor(color: string | string[] | undefined): string | undefined {
  let value = Array.isArray(color) ? color[0] : color
  if (!value) {
    return undefined
  }
  value = (value.charCodeAt(0) === 35 ? value.slice(1) : value).toLowerCase()
  if (value.length === 3 || value.length === 4) {
    value = value
      .split('')
      .map((char) => char + char)
      .join('')
  }
  return value
}

const FONT_STYLE_ORDER = ['italic', 'bold', 'underline', 'strikethrough'] as const
const FONT_STYLE_ALIASES: Record<string, string> = { 'line-through': 'strikethrough' }

export function normalizeThemeFontStyle(fontStyle: string | undefined): string {
  if (!fontStyle) {
    return ''
  }
  const styles = new Set(
    fontStyle
      .split(/[\s,]+/)
      .map((style) => style.trim().toLowerCase())
      .map((style) => FONT_STYLE_ALIASES[style] ?? style)
      .filter(Boolean)
  )
  return FONT_STYLE_ORDER.filter((style) => styles.has(style)).join(' ')
}

export function colorStyleKey(color: string, fontStyle: string): string {
  return fontStyle ? `${color}|${fontStyle}` : color
}

// Monarch languages, Pierre-tokenized ones and plugin syntax overlays emit Monaco or `md.` token
// names instead of raw scopes, so the theme needs a rule for each of those too.
function monacoTokenNameRules(
  theme: ThemeRegistrationResolved,
  themed: ReadonlySet<string>
): Monaco.editor.ITokenThemeRule[] {
  const tokenColors = (theme.settings ?? []).flatMap(({ scope, settings }) =>
    scope && settings
      ? [{ scope, settings: { foreground: settings.foreground, fontStyle: settings.fontStyle } }]
      : []
  )
  return pluginMonacoTokenRules(tokenColors, (color) => normalizeThemeColor(color) ?? null)
    .filter((rule) => !themed.has(rule.token))
    .map((rule) => ({ ...rule, fontStyle: normalizeThemeFontStyle(rule.fontStyle) || undefined }))
}

export function convertShikiThemeToMonaco(
  theme: ThemeRegistrationResolved
): Monaco.editor.IStandaloneThemeData {
  const rules: Monaco.editor.ITokenThemeRule[] = []
  let globalForeground: string | undefined
  let globalBackground: string | undefined
  for (const setting of theme.settings ?? []) {
    const { foreground, background, fontStyle } = setting.settings ?? {}
    if (!setting.scope) {
      globalForeground ??= normalizeThemeColor(foreground)
      globalBackground ??= normalizeThemeColor(background)
      continue
    }
    if (!foreground && !background && !fontStyle) {
      continue
    }
    const scopes = Array.isArray(setting.scope) ? setting.scope : [setting.scope]
    const normalizedForeground = normalizeThemeColor(foreground)
    const normalizedBackground = normalizeThemeColor(background)
    const normalizedFontStyle = normalizeThemeFontStyle(fontStyle)
    for (const scope of scopes) {
      rules.push({
        token: scope,
        foreground: normalizedForeground,
        background: normalizedBackground,
        fontStyle: normalizedFontStyle || undefined
      })
    }
  }
  rules.push(
    ...synthesizeSemanticTokenThemeRules(theme, normalizeThemeColor, normalizeThemeFontStyle)
  )
  rules.push(...monacoTokenNameRules(theme, new Set(rules.map((rule) => rule.token))))

  const colors: Monaco.editor.IColors = {}
  for (const [key, value] of Object.entries(theme.colors ?? {})) {
    const normalized = normalizeThemeColor(value)
    if (normalized) {
      colors[key] = `#${normalized}`
    }
  }
  // Why: with inherit:false Monaco falls back to `vs` defaults for any missing
  // editor color; a dark theme without an explicit background would flash white.
  if (!colors['editor.background'] && globalBackground) {
    colors['editor.background'] = `#${globalBackground}`
  }
  if (!colors['editor.foreground'] && globalForeground) {
    colors['editor.foreground'] = `#${globalForeground}`
  }

  return {
    base: theme.type === 'light' ? 'vs' : 'vs-dark',
    inherit: false,
    colors,
    rules
  }
}

// Ordering matters: the highlighter's active theme and the reverse color→scope
// index must both be current *before* Monaco retokenizes, so setTheme is last.
export async function applyShikiMonacoTheme(
  monaco: MonacoModule,
  shikiThemeName: string,
  monacoThemeName: string
): Promise<Monaco.editor.IStandaloneThemeData> {
  const highlighter = await getShikiHighlighter()
  const { colorMap } = highlighter.setTheme(shikiThemeName)
  const themeData = convertShikiThemeToMonaco(highlighter.getTheme(shikiThemeName))

  currentApplication.colorMap = [...colorMap]
  currentApplication.scopeByColorStyle.clear()
  for (const rule of themeData.rules) {
    const color = normalizeThemeColor(rule.foreground)
    if (!color) {
      continue
    }
    const key = colorStyleKey(color, normalizeThemeFontStyle(rule.fontStyle))
    if (!currentApplication.scopeByColorStyle.has(key)) {
      currentApplication.scopeByColorStyle.set(key, rule.token)
    }
  }

  monaco.editor.defineTheme(monacoThemeName, themeData)
  // Monaco's theme is global; under OS forced colors its high-contrast theme must stay.
  if (!getForcedColorsPalette()) {
    monaco.editor.setTheme(monacoThemeName)
  }
  return themeData
}
