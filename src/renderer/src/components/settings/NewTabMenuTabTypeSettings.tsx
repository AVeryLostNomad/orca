import type { GlobalSettings } from '../../../../shared/settings/global-settings-types'
import { useTranslate } from '@/i18n/use-translate'
import { SearchableSetting } from './section-layout/SearchableSetting'
import { SettingsSwitchRow } from './form-controls/SettingsFormControls'

type NewTabMenuTabTypeSettingsProps = {
  settings: GlobalSettings
  updateSettings: (updates: Partial<GlobalSettings>) => void
}

// Opt-outs for the non-terminal tab types in the new-tab menu, mirroring how
// individual agent types can be disabled to keep the menu focused.
export function NewTabMenuTabTypeSettings({
  settings,
  updateSettings
}: NewTabMenuTabTypeSettingsProps): React.JSX.Element {
  const t = useTranslate()
  const vscodeEnabled = settings.newTabVSCodeEnabled !== false
  const vscodeTitle = t(
    'auto.components.settings.NewTabMenuTabTypeSettings.vscodeTitle',
    'VS Code Tab'
  )
  const vscodeDescription = t(
    'auto.components.settings.NewTabMenuTabTypeSettings.vscodeDescription',
    'Offer "New VS Code Tab" in the new tab menu.'
  )
  return (
    <SearchableSetting
      title={vscodeTitle}
      description={vscodeDescription}
      keywords={['vscode', 'vs code', 'code server', 'new tab', 'menu', 'editor']}
    >
      <SettingsSwitchRow
        label={vscodeTitle}
        description={vscodeDescription}
        checked={vscodeEnabled}
        onChange={() => updateSettings({ newTabVSCodeEnabled: !vscodeEnabled })}
      />
    </SearchableSetting>
  )
}
