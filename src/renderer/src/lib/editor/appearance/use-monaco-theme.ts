import { useEffect, useSyncExternalStore } from 'react'
import { useForcedColorsPalette } from '@/hooks/theme/use-forced-colors-palette'
import {
  ensureEditorThemeController,
  getMonacoThemeName,
  subscribeMonacoThemeName
} from '@/lib/monaco-highlighting/editor-theme-controller'

/** The Monaco theme every editor surface uses. Monaco's theme is global, so all of them must agree. */
export function useMonacoTheme(): string {
  useEffect(ensureEditorThemeController, [])
  const themeName = useSyncExternalStore(subscribeMonacoThemeName, getMonacoThemeName)
  const forcedColors = useForcedColorsPalette()
  // Why: OS forced colors win over every theme; Monaco's high-contrast themes follow the OS canvas.
  return forcedColors ? (forcedColors.dark ? 'hc-black' : 'hc-light') : themeName
}
