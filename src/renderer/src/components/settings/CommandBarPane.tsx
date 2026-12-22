import type { GlobalSettings } from '../../../../shared/settings/global-settings-types'
import { resolveCommandBarPreferences } from '../../../../shared/command-bar-preferences'
import { useTranslate } from '@/i18n/use-translate'
import { SearchableSetting } from './section-layout/SearchableSetting'
import { SettingsSubsectionHeader, SettingsSwitchRow } from './form-controls/SettingsFormControls'
import { getCommandBarSettingRows, type CommandBarSettingRow } from './command-bar-settings-copy'

type CommandBarPaneProps = {
  settings: Pick<GlobalSettings, 'commandBar'>
  updateSettings: (updates: Partial<GlobalSettings>) => void
}

export function CommandBarPane({
  settings,
  updateSettings
}: CommandBarPaneProps): React.JSX.Element {
  const t = useTranslate()
  const preferences = resolveCommandBarPreferences(settings)
  const rows = getCommandBarSettingRows()
  const renderRow = (row: CommandBarSettingRow): React.JSX.Element => (
    <SearchableSetting
      key={row.key}
      title={row.title}
      description={row.description}
      keywords={row.keywords}
    >
      <SettingsSwitchRow
        label={row.title}
        description={row.description}
        checked={preferences[row.key]}
        onChange={() =>
          updateSettings({
            commandBar: { ...settings.commandBar, [row.key]: !preferences[row.key] }
          })
        }
      />
    </SearchableSetting>
  )

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <SettingsSubsectionHeader
          title={t('settings.commandBar.openGroup.title', 'When the Bar Opens')}
          description={t(
            'settings.commandBar.openGroup.description',
            'What the command bar lists before you type.'
          )}
        />
        {rows.filter((row) => row.group === 'open').map(renderRow)}
      </div>
      <div className="space-y-2">
        <SettingsSubsectionHeader
          title={t('settings.commandBar.searchGroup.title', 'While Searching')}
          description={t(
            'settings.commandBar.searchGroup.description',
            'Which kinds of results appear as you type.'
          )}
        />
        {rows.filter((row) => row.group === 'search').map(renderRow)}
      </div>
    </div>
  )
}
