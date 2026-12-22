import type { GlobalSettings } from '../../../../shared/settings/global-settings-types'
import { useTranslate } from '@/i18n/use-translate'
import { SearchableSetting } from './section-layout/SearchableSetting'
import { SettingsRow } from './form-controls/SettingsFormControls'
import { CodeEditorThemeSelect } from './appearance/themes/AppearanceThemeControl'
import { getEditorColorThemeSearchEntry } from './editor/editor-pane-search'

/** The code editor, diff and notebook theme for each app mode. */
export function EditorColorThemeSetting({
  settings,
  updateSettings
}: {
  settings: GlobalSettings
  updateSettings: (updates: Partial<GlobalSettings>) => void
}): React.JSX.Element {
  const t = useTranslate()
  const entry = getEditorColorThemeSearchEntry()
  const slots = [
    {
      base: 'light' as const,
      label: t('settings.appearance.editorTheme.light', 'Light editor theme'),
      description: t(
        'settings.appearance.editorTheme.lightDescription',
        'Editor, diff and notebook colors in light mode.'
      )
    },
    {
      base: 'dark' as const,
      label: t('settings.appearance.editorTheme.dark', 'Dark editor theme'),
      description: t(
        'settings.appearance.editorTheme.darkDescription',
        'Editor, diff and notebook colors in dark mode.'
      )
    }
  ]
  return (
    <SearchableSetting {...entry} className="divide-y divide-border">
      {slots.map((slot) => (
        <SettingsRow
          key={slot.base}
          label={slot.label}
          description={slot.description}
          control={
            <CodeEditorThemeSelect
              base={slot.base}
              label={slot.label}
              settings={settings}
              updateSettings={updateSettings}
            />
          }
        />
      ))}
    </SearchableSetting>
  )
}
