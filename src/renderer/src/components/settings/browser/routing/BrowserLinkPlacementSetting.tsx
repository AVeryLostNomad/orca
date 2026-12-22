import type { GlobalSettings } from '../../../../../../shared/settings/global-settings-types'
import {
  DEFAULT_BROWSER_LINK_OPEN_AS,
  type BrowserLinkOpenAs
} from '../../../../../../shared/browser/navigation/browser-link-opening-settings'
import { SearchableSetting } from '../../section-layout/SearchableSetting'
import { SettingsRow, SettingsSegmentedControl } from '../../form-controls/SettingsFormControls'
import { getLinkPlacementSearchEntry } from './browser-link-routing-copy'
import { useTranslate } from '../../../../i18n/use-translate'

type BrowserLinkPlacementSettingProps = {
  settings: Pick<GlobalSettings, 'openLinksInAppPlacement'>
  updateSettings: (updates: Partial<GlobalSettings>) => void
}

export function BrowserLinkPlacementSetting({
  settings,
  updateSettings
}: BrowserLinkPlacementSettingProps): React.JSX.Element {
  const t = useTranslate()
  const entry = getLinkPlacementSearchEntry(t)

  return (
    <SearchableSetting
      title={entry.title}
      description={entry.description}
      keywords={entry.keywords}
    >
      <SettingsRow
        label={entry.title}
        description={entry.description}
        control={
          <SettingsSegmentedControl<BrowserLinkOpenAs>
            value={settings.openLinksInAppPlacement ?? DEFAULT_BROWSER_LINK_OPEN_AS}
            onChange={(value) => updateSettings({ openLinksInAppPlacement: value })}
            ariaLabel={entry.title}
            size="sm"
            options={[
              {
                value: 'auto',
                label: t('auto.components.settings.BrowserLinkPlacementSetting.auto', 'Auto')
              },
              {
                value: 'split',
                label: t('auto.components.settings.BrowserLinkPlacementSetting.split', 'Split')
              },
              {
                value: 'tab',
                label: t('auto.components.settings.BrowserLinkPlacementSetting.tab', 'Tab')
              }
            ]}
          />
        }
      />
    </SearchableSetting>
  )
}
