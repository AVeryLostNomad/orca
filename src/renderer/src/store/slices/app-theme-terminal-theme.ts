import type { StateCreator } from 'zustand'
import type { AppThemeTerminalTheme } from '@/lib/app-theme/app-theme-terminal-theme'
import type { AppState } from '../types'

export type AppThemeTerminalThemeSlice = {
  /** Ephemeral: xterm colors derived from the active app theme (null when the app theme is Orca default). */
  appThemeTerminalTheme: AppThemeTerminalTheme | null
  setAppThemeTerminalTheme: (theme: AppThemeTerminalTheme | null) => void
}

export const createAppThemeTerminalThemeSlice: StateCreator<
  AppState,
  [],
  [],
  AppThemeTerminalThemeSlice
> = (set, get) => ({
  appThemeTerminalTheme: null,
  setAppThemeTerminalTheme: (theme) => {
    const current = get().appThemeTerminalTheme
    if (
      current === theme ||
      (current && theme && current.appThemeId === theme.appThemeId && current.mode === theme.mode)
    ) {
      return
    }
    set({ appThemeTerminalTheme: theme })
  }
})
