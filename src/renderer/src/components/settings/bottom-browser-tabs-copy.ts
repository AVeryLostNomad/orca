import { translate } from '@/i18n/i18n'
import type { SettingsSearchEntry } from './search/settings-search'
import { translateSearchKeyword } from './search/settings-search-keywords'

export function getBottomBrowserTabsSettingTitle(): string {
  return translate('settings.browser.bottomBrowserTabs.title', 'Bottom Browser Tabs')
}

export function getBottomBrowserTabsSettingDescription(): string {
  return translate(
    'settings.browser.bottomBrowserTabs.description',
    'Pages pinned to the status bar that slide up as a drawer. Projects can add more with bottomBrowserTabs in orca.yaml.'
  )
}

export function getBottomBrowserTabsSearchEntry(): SettingsSearchEntry {
  return {
    title: getBottomBrowserTabsSettingTitle(),
    description: getBottomBrowserTabsSettingDescription(),
    keywords: [
      ...translateSearchKeyword('settings.browser.bottomBrowserTabs.keyword.browser', 'browser'),
      ...translateSearchKeyword('settings.browser.bottomBrowserTabs.keyword.bottom', 'bottom'),
      ...translateSearchKeyword('settings.browser.bottomBrowserTabs.keyword.drawer', 'drawer'),
      ...translateSearchKeyword(
        'settings.browser.bottomBrowserTabs.keyword.statusbar',
        'status bar'
      ),
      ...translateSearchKeyword('settings.browser.bottomBrowserTabs.keyword.board', 'board'),
      ...translateSearchKeyword('settings.browser.bottomBrowserTabs.keyword.azure', 'azure'),
      ...translateSearchKeyword('settings.browser.bottomBrowserTabs.keyword.pinned', 'pinned'),
      ...translateSearchKeyword('settings.browser.bottomBrowserTabs.keyword.tabs', 'tabs')
    ]
  }
}
