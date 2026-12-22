import type { GlobalSettings } from '../settings/global-settings-types'
import type { RuntimeMobileTerminalTheme } from '../remote-runtime/session-graph/runtime-mobile-session-tab-contracts'
import { normalizeTerminalMinimumContrastRatio } from './terminal-minimum-contrast-settings'
import {
  terminalColorOverridesForSlot,
  withTerminalColorOverrides
} from './terminal-color-overrides'
import {
  resolveTerminalPalette,
  type TerminalPalette,
  type TerminalPaletteSettings
} from './terminal-theme-selection'

export type MobileTerminalThemeSettings = TerminalPaletteSettings &
  Partial<
    Pick<
      GlobalSettings,
      | 'terminalFollowsAppTheme'
      | 'terminalBackgroundOpacity'
      | 'terminalCursorOpacity'
      | 'terminalMinimumContrastRatio'
    >
  >

function hexToRgba(hex: string, alpha: number): string {
  let clean = hex.replace('#', '')
  if (clean.length === 3) {
    clean = clean
      .split('')
      .map((character) => character + character)
      .join('')
  }
  const r = Number.parseInt(clean.slice(0, 2), 16)
  const g = Number.parseInt(clean.slice(2, 4), 16)
  const b = Number.parseInt(clean.slice(4, 6), 16)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

function isHexColor(value: string | undefined): value is string {
  return typeof value === 'string' && /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(value)
}

/** The terminal palette a phone draws, from the settings of the host whose terminals it shows. */
export function resolveMobileTerminalTheme(
  settings: MobileTerminalThemeSettings | null | undefined,
  systemPrefersDark: boolean,
  appThemePalette?: Pick<TerminalPalette, 'mode' | 'theme'> | null
): RuntimeMobileTerminalTheme | undefined {
  if (!settings) {
    return undefined
  }
  const palette = resolveTerminalPalette(settings, systemPrefersDark)
  // The desktop paints the app theme's colors when the terminal follows it; the phone draws the same.
  const base =
    settings.terminalFollowsAppTheme !== false &&
    appThemePalette?.theme &&
    appThemePalette.mode === palette.mode
      ? withTerminalColorOverrides(
          appThemePalette.theme,
          terminalColorOverridesForSlot(settings, palette.useLightVariant ? 'light' : 'dark')
        )
      : palette.theme
  // Copy: the opacity writes below must not mutate the shared theme catalog entry.
  const resolvedTheme = base ? { ...base } : undefined
  if (!resolvedTheme) {
    return undefined
  }
  if (settings.terminalBackgroundOpacity !== undefined && isHexColor(resolvedTheme.background)) {
    resolvedTheme.background = hexToRgba(
      resolvedTheme.background,
      settings.terminalBackgroundOpacity
    )
  }
  if (settings.terminalCursorOpacity !== undefined && isHexColor(resolvedTheme.cursor)) {
    resolvedTheme.cursor = hexToRgba(resolvedTheme.cursor, settings.terminalCursorOpacity)
  }

  const theme: Record<string, string> = {}
  for (const [key, value] of Object.entries(resolvedTheme)) {
    if (typeof value === 'string') {
      theme[key] = value
    }
  }
  return {
    mode: palette.mode,
    theme: theme as RuntimeMobileTerminalTheme['theme'],
    // Send explicit contrast floor so mobile matches desktop rendering (#10754).
    minimumContrastRatio: normalizeTerminalMinimumContrastRatio(
      settings.terminalMinimumContrastRatio
    )
  }
}
