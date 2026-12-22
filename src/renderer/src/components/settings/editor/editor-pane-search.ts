import { translate } from '@/i18n/i18n'
import { createLocalizedCatalog } from '@/i18n/localized-catalog'
import { translateSearchKeyword } from '../search/settings-search-keywords'
import { getUnitySettingsSearchEntries } from '../unity-settings-search'
import { getGeneralEditorSearchEntries } from './general-editor-search'

export const getEditorColorThemeSearchEntry = createLocalizedCatalog(() => ({
  title: translate(
    'auto.components.settings.general.search.editorColorTheme',
    'Editor Color Theme'
  ),
  description: translate(
    'auto.components.settings.general.search.editorColorThemeDesc',
    'Syntax and editor colors for code files — bundled themes plus color themes installed in VS Code, Cursor, or VSCodium.'
  ),
  keywords: [
    ...translateSearchKeyword('auto.components.settings.general.search.e1ee631696', 'editor'),
    ...translateSearchKeyword('auto.components.settings.general.search.editorThemeKw', 'theme'),
    ...translateSearchKeyword('auto.components.settings.general.search.editorColorKw', 'color'),
    ...translateSearchKeyword(
      'auto.components.settings.general.search.editorSyntaxKw',
      'syntax highlighting'
    ),
    ...translateSearchKeyword('auto.components.settings.general.search.editorVsCodeKw', 'vs code'),
    ...translateSearchKeyword('settings.appearance.editorTheme.keyword.code', 'code'),
    ...translateSearchKeyword('settings.appearance.editorTheme.keyword.monaco', 'monaco', {
      englishOnly: true
    }),
    ...translateSearchKeyword('auto.components.settings.appearance.search.262fe1d24f', 'dark'),
    ...translateSearchKeyword('auto.components.settings.appearance.search.44d873fd18', 'light')
  ]
}))

export const getLanguageServersSearchEntry = createLocalizedCatalog(() => ({
  title: translate(
    'auto.components.settings.general.search.languageServers',
    'Code Intelligence (Language Servers)'
  ),
  description: translate(
    'auto.components.settings.general.search.languageServersDesc',
    'Rich intellisense in the file editor: completions, diagnostics, go-to-definition and more.'
  ),
  keywords: [
    ...translateSearchKeyword('auto.components.settings.general.search.lspKw', 'lsp'),
    ...translateSearchKeyword(
      'auto.components.settings.general.search.languageServerKw',
      'language server'
    ),
    ...translateSearchKeyword(
      'auto.components.settings.general.search.intellisenseKw',
      'intellisense'
    ),
    ...translateSearchKeyword(
      'auto.components.settings.general.search.completionsKw',
      'completions'
    ),
    ...translateSearchKeyword(
      'auto.components.settings.general.search.diagnosticsKw',
      'diagnostics'
    )
  ]
}))

/** Every row of the top-level Editor section. */
export const getEditorPaneSearchEntries = createLocalizedCatalog(() => [
  getEditorColorThemeSearchEntry(),
  ...getGeneralEditorSearchEntries(),
  getLanguageServersSearchEntry(),
  ...getUnitySettingsSearchEntries()
])
