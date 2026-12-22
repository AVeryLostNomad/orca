import { translate } from '@/i18n/i18n'
import { createLocalizedCatalog } from '@/i18n/localized-catalog'
import { translateSearchKeyword } from '../search/settings-search-keywords'

export const getNewTabMenuSearchEntries = createLocalizedCatalog(() => [
  {
    title: translate('auto.components.settings.general.search.newTabVscode', 'VS Code Tab'),
    description: translate(
      'auto.components.settings.general.search.newTabVscodeDesc',
      'Offer "New VS Code Tab" in the new tab menu.'
    ),
    keywords: [
      ...translateSearchKeyword('auto.components.settings.general.search.vscodeKw', 'vscode'),
      ...translateSearchKeyword('auto.components.settings.general.search.vsCodeKw', 'vs code'),
      ...translateSearchKeyword(
        'auto.components.settings.general.search.codeServerKw',
        'code server'
      ),
      ...translateSearchKeyword('auto.components.settings.general.search.newTabKw', 'new tab'),
      ...translateSearchKeyword('auto.components.settings.general.search.menuKw', 'menu')
    ]
  },
  {
    title: translate('auto.components.settings.general.search.newTabDataStudio', 'Data Studio Tab'),
    description: translate(
      'auto.components.settings.general.search.newTabDataStudioDesc',
      'Offer "New Data Studio Tab" in the new tab menu.'
    ),
    keywords: [
      ...translateSearchKeyword(
        'auto.components.settings.general.search.dataStudioKw',
        'data studio'
      ),
      ...translateSearchKeyword('auto.components.settings.general.search.databaseKw', 'database'),
      ...translateSearchKeyword('auto.components.settings.general.search.sqlKw', 'sql'),
      ...translateSearchKeyword('auto.components.settings.general.search.newTabKw', 'new tab'),
      ...translateSearchKeyword('auto.components.settings.general.search.menuKw', 'menu')
    ]
  }
])
