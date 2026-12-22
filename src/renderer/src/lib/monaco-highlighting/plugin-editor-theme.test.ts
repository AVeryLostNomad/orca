import { expect, it } from 'vitest'
import darkPlus from '@shikijs/themes/dark-plus'
import tsx from '@shikijs/langs/tsx'
import { pluginMonacoTokenRules } from '@/lib/editor/appearance/plugin-monaco-token-rules'
import { convertShikiThemeToMonaco } from './monaco-shiki-theme'
import { shikiThemeFromPluginMonacoTheme } from './plugin-editor-theme'
import { getShikiHighlighter } from './shiki-highlighter'

it('colors code with a plugin theme and falls back to Dark+ only where the plugin is silent', async () => {
  const highlighter = await getShikiHighlighter()
  highlighter.loadThemeSync(darkPlus)
  await highlighter.loadLanguage(tsx)
  highlighter.loadThemeSync(
    shikiThemeFromPluginMonacoTheme(
      {
        name: 'plugin-theme',
        data: {
          base: 'vs-dark',
          inherit: true,
          colors: { 'editor.background': '#101020', 'editor.foreground': '#eeeeee' },
          rules: pluginMonacoTokenRules(
            [{ scope: 'keyword', settings: { foreground: '#ff00ff' } }],
            (color) => color
          )
        }
      },
      highlighter.getTheme('dark-plus')
    )
  )
  const colors = Object.fromEntries(
    highlighter
      .codeToTokensBase('return "x" + y // hi', { lang: 'tsx', theme: 'plugin-theme' })
      .flat()
      .map((token) => [token.content.trim(), token.color])
  )
  // Dark+ colors `keyword.control` itself; the plugin's broader `keyword` must still win.
  expect(colors.return).toBe('#FF00FF')
  expect(colors['"x"']).toBe('#CE9178')
  expect(colors['// hi']).toBe('#6A9955')

  const monaco = convertShikiThemeToMonaco(highlighter.getTheme('plugin-theme'))
  expect(monaco.colors['editor.background']).toBe('#101020')
  // Pierre-tokenized languages and syntax overlays emit `md.` and Monaco token names.
  expect(monaco.rules).toContainEqual(
    expect.objectContaining({ token: 'md.keyword', foreground: 'ff00ff' })
  )
})
