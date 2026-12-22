import type React from 'react'
import { Suspense } from 'react'
import type { GlobalSettings } from '../../../../shared/settings/global-settings-types'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { useTranslate } from '@/i18n/use-translate'
import { lazyWithRetry } from '@/app-shell/startup/lazy-with-retry'
import { GeneralEditorSettingsSection } from './editor/GeneralEditorSettingsSection'
import { EditorColorThemeSetting } from './EditorColorThemeSetting'
import { LanguageServerSettings } from './LanguageServerSettings'
import { SettingsGroup } from './section-layout/SettingsGroup'
import { UnitySettings } from './UnitySettings'

// Why lazy: the preview boots Monaco; settings sections must not pull it in eagerly.
const EditorSettingsPreview = lazyWithRetry(
  () =>
    import('./EditorSettingsPreview').then((module) => ({
      default: module.EditorSettingsPreview
    })),
  { reloadKey: 'editor-settings-preview' }
)

type EditorPaneProps = {
  settings: GlobalSettings
  updateSettings: (updates: Partial<GlobalSettings>) => void
  fontSuggestions: string[]
  onRequestFontSuggestions?: () => void
}

export function EditorPane({
  settings,
  updateSettings,
  fontSuggestions,
  onRequestFontSuggestions
}: EditorPaneProps): React.JSX.Element {
  const t = useTranslate()
  // Why: a sticky preview beside a few search matches reads as clutter, so show it only unfiltered.
  const showPreview = useAppStoreKey('settingsSearchQuery', (query) => query.trim() === '')

  const sections = (
    <div className="min-w-0 space-y-6">
      <SettingsGroup title={t('settings.editor.groups.appearance', 'Colors')}>
        <EditorColorThemeSetting settings={settings} updateSettings={updateSettings} />
      </SettingsGroup>
      <GeneralEditorSettingsSection
        settings={settings}
        updateSettings={updateSettings}
        fontSuggestions={fontSuggestions}
        onRequestFontSuggestions={onRequestFontSuggestions}
      />
      <SettingsGroup title={t('settings.editor.groups.languageServers', 'Language servers')}>
        <LanguageServerSettings settings={settings} updateSettings={updateSettings} />
      </SettingsGroup>
      <UnitySettings settings={settings} updateSettings={updateSettings} />
    </div>
  )

  if (!showPreview) {
    return sections
  }

  // Why container queries: the pane renders inside the settings column, so the
  // viewport breakpoints never describe the actual column width.
  return (
    <div className="@container/editor-pane">
      {/* Always a grid: a flex→grid flip on the same element loses to `.flex` in the utilities cascade. */}
      <div className="grid grid-cols-1 items-start gap-6 @3xl/editor-pane:grid-cols-[minmax(0,1fr)_minmax(300px,380px)] @3xl/editor-pane:gap-8">
        <div className="min-w-0 @3xl/editor-pane:sticky @3xl/editor-pane:top-0 @3xl/editor-pane:order-2 @3xl/editor-pane:self-start">
          <Suspense fallback={null}>
            <EditorSettingsPreview settings={settings} />
          </Suspense>
        </div>
        <div className="min-w-0 @3xl/editor-pane:order-1">{sections}</div>
      </div>
    </div>
  )
}
