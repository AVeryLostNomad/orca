import type { ThemeRegistration, ThemeRegistrationResolved } from '@shikijs/core'
import type { PluginMonacoTheme } from '@/lib/editor/appearance/plugin-monaco-theme'
import { PIERRE_TOKEN_PREFIX } from '@/lib/editor/appearance/plugin-monaco-token-rules'

function hasPrefixIn(tokens: ReadonlySet<string>, scope: string): boolean {
  for (let end = scope.length; end > 0; end = scope.lastIndexOf('.', end - 1)) {
    if (tokens.has(scope.slice(0, end))) {
      return true
    }
  }
  return false
}

/** A plugin (or followed app) theme as a TextMate theme. Scopes it leaves unset keep the colors of
 *  VS Code's default theme of the same base, since plugin themes may set only UI colors. */
export function shikiThemeFromPluginMonacoTheme(
  { name, data }: PluginMonacoTheme,
  base: ThemeRegistrationResolved
): ThemeRegistration {
  const rules = data.rules.filter((rule) => !rule.token.startsWith(PIERRE_TOKEN_PREFIX))
  const ownTokens = new Set(rules.map((rule) => rule.token))
  // Why drop them: the base's `keyword.control` would outrank the plugin's plain `keyword`.
  const inherited = base.settings.flatMap(({ scope, settings }) => {
    const kept = [scope ?? []]
      .flat()
      .filter((selector) => !hasPrefixIn(ownTokens, selector.split(' ').at(-1) ?? selector))
    return kept.length > 0 ? [{ scope: kept, settings }] : []
  })
  return {
    name,
    type: base.type,
    colors: { ...base.colors, ...data.colors },
    settings: [
      {
        settings: {
          foreground: data.colors['editor.foreground'],
          background: data.colors['editor.background']
        }
      },
      ...inherited,
      ...rules.map(({ token, foreground, fontStyle }) => ({
        scope: token,
        settings: { foreground, fontStyle }
      }))
    ]
  }
}
