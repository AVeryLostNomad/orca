import { useEffect, useMemo, useState } from 'react'
import type { LocalEditorThemeDescriptor } from '../../../../../../shared/editor-theme-types'
import {
  BUNDLED_EDITOR_THEMES,
  encodeLocalEditorThemeId,
  getBundledEditorTheme,
  isLocalEditorThemeId
} from '@/lib/monaco-highlighting/editor-theme-catalog'
import { useTranslate } from '@/i18n/use-translate'
import type { SettingsSearchableSelectGroup } from '../../form-controls/SettingsSearchableSelect'

/** A bundled VS Code theme, or one scanned from an installed VS Code, Cursor or VSCodium. */
export function isVsCodeThemeId(id: string | null | undefined): id is string {
  return Boolean(id) && (isLocalEditorThemeId(id!) || getBundledEditorTheme(id!) !== undefined)
}

function isLightUiTheme(uiTheme: string): boolean {
  return uiTheme === 'vs' || uiTheme === 'hc-light'
}

function useLocalEditorThemes(): LocalEditorThemeDescriptor[] {
  const [localThemes, setLocalThemes] = useState<LocalEditorThemeDescriptor[]>([])
  useEffect(() => {
    let cancelled = false
    void window.api?.editorThemes?.list().then(
      (themes) => {
        if (!cancelled && Array.isArray(themes)) {
          setLocalThemes(themes)
        }
      },
      // Local editors are optional; the bundled list stands alone.
      () => {}
    )
    return () => {
      cancelled = true
    }
  }, [])
  return localThemes
}

/** Picker groups for one mode's VS Code themes; a selected theme that is gone keeps a visible row. */
export function useVsCodeThemeGroups(
  base: 'light' | 'dark',
  selected: string | null | undefined
): SettingsSearchableSelectGroup[] {
  const t = useTranslate()
  const localThemes = useLocalEditorThemes()
  return useMemo(() => {
    const local = localThemes
      .filter((theme) => isLightUiTheme(theme.uiTheme) === (base === 'light'))
      .map((theme) => ({
        value: encodeLocalEditorThemeId(theme),
        label: `${theme.sourceName} · ${theme.label}`
      }))
      .sort((a, b) => a.label.localeCompare(b.label))
    const missing =
      isLocalEditorThemeId(selected ?? '') && !local.some((option) => option.value === selected)
        ? [
            {
              value: selected!,
              label: t('auto.components.settings.EditorColorThemeSetting.missing', 'Missing theme')
            }
          ]
        : []
    return [
      {
        key: 'vscode-bundled',
        heading: t('settings.appearance.vscodeThemes.bundled', 'VS Code themes'),
        options: BUNDLED_EDITOR_THEMES.filter((theme) => theme.kind === base).map((theme) => ({
          value: theme.id,
          label: theme.label
        }))
      },
      {
        key: 'vscode-local',
        heading: t('settings.appearance.vscodeThemes.local', 'From your editors'),
        options: [...local, ...missing]
      }
    ]
  }, [base, localThemes, selected, t])
}
