import type React from 'react'
import type { GlobalSettings } from '../../../../shared/settings/global-settings-types'
import { SearchableSetting } from './section-layout/SearchableSetting'
import { SettingsSwitchRow } from './form-controls/SettingsFormControls'
import { getSidebarShortcutTogglesBackEntry } from './appearance/appearance-sidebar-search'

type SidebarShortcutTogglesBackSettingProps = {
  settings: GlobalSettings
  updateSettings: (updates: Partial<GlobalSettings>) => void
  forceVisible: boolean
}

export function SidebarShortcutTogglesBackSetting({
  settings,
  updateSettings,
  forceVisible
}: SidebarShortcutTogglesBackSettingProps): React.JSX.Element {
  const entry = getSidebarShortcutTogglesBackEntry()
  return (
    <SearchableSetting
      title={entry.title}
      description={entry.description}
      keywords={entry.keywords}
      forceVisible={forceVisible}
    >
      <SettingsSwitchRow
        label={entry.title}
        description={entry.description}
        checked={settings.sidebarShortcutTogglesBack === true}
        onChange={() =>
          updateSettings({
            sidebarShortcutTogglesBack: settings.sidebarShortcutTogglesBack !== true
          })
        }
      />
    </SearchableSetting>
  )
}
