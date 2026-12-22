import { useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import type { GlobalSettings } from '../../../../shared/settings/global-settings-types'
import {
  MAX_BOTTOM_BROWSER_TABS,
  normalizeBottomBrowserTabUrl,
  normalizeBottomBrowserTabs
} from '../../../../shared/bottom-browser-tabs'
import { Button } from '../ui/button'
import { Input } from '../ui/input'
import { Label } from '../ui/label'
import { SearchableSetting } from './section-layout/SearchableSetting'
import { useTranslate } from '@/i18n/use-translate'
import {
  getBottomBrowserTabsSearchEntry,
  getBottomBrowserTabsSettingDescription,
  getBottomBrowserTabsSettingTitle
} from './bottom-browser-tabs-copy'

type BottomBrowserTabsSettingProps = {
  settings: Pick<GlobalSettings, 'bottomBrowserTabs'>
  updateSettings: (updates: Partial<GlobalSettings>) => void
}

export function BottomBrowserTabsSetting({
  settings,
  updateSettings
}: BottomBrowserTabsSettingProps): React.JSX.Element {
  const t = useTranslate()
  const tabs = settings.bottomBrowserTabs ?? []
  const [title, setTitle] = useState('')
  const [url, setUrl] = useState('')
  const normalizedUrl = normalizeBottomBrowserTabUrl(url)
  const canAdd =
    normalizedUrl !== null &&
    tabs.length < MAX_BOTTOM_BROWSER_TABS &&
    !tabs.some((tab) => tab.url === normalizedUrl)
  const settingTitle = getBottomBrowserTabsSettingTitle()
  const description = getBottomBrowserTabsSettingDescription()

  return (
    <SearchableSetting
      title={settingTitle}
      description={description}
      keywords={getBottomBrowserTabsSearchEntry().keywords}
      className="space-y-2 py-2"
    >
      <div className="space-y-0.5">
        <Label>{settingTitle}</Label>
        <p className="text-xs text-muted-foreground">{description}</p>
      </div>
      {tabs.length > 0 ? (
        <ul className="space-y-1">
          {tabs.map((tab) => (
            <li key={tab.url} className="flex items-center gap-2 text-xs">
              <span className="w-40 shrink-0 truncate font-medium">{tab.title}</span>
              <span className="min-w-0 flex-1 truncate text-muted-foreground">{tab.url}</span>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="size-7"
                aria-label={t('settings.browser.bottomBrowserTabs.remove', 'Remove')}
                onClick={() =>
                  updateSettings({
                    bottomBrowserTabs: tabs.filter((candidate) => candidate.url !== tab.url)
                  })
                }
              >
                <Trash2 className="size-3.5" />
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      <form
        className="flex items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          if (!canAdd) {
            return
          }
          updateSettings({
            bottomBrowserTabs: normalizeBottomBrowserTabs([...tabs, { title, url: normalizedUrl }])
          })
          setTitle('')
          setUrl('')
        }}
      >
        <Input
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder={t('settings.browser.bottomBrowserTabs.namePlaceholder', 'Name')}
          className="w-40"
        />
        <Input
          value={url}
          onChange={(event) => setUrl(event.target.value)}
          placeholder={t(
            'settings.browser.bottomBrowserTabs.urlPlaceholder',
            'https://dev.azure.com/…'
          )}
          spellCheck={false}
          autoCapitalize="none"
          autoCorrect="off"
          className="min-w-0 flex-1"
        />
        <Button type="submit" size="sm" variant="outline" disabled={!canAdd}>
          <Plus className="size-3.5" />
          {t('settings.browser.bottomBrowserTabs.add', 'Add')}
        </Button>
      </form>
    </SearchableSetting>
  )
}
