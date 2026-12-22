import { useAppStore } from '@/store'
import { leaveSettingsThen } from './page/settings-leave-guard'

/** The Settings dialog itself: its own Escape and focus handling treat it as the page, not a layer above it. */
export const SETTINGS_MODAL_SELECTOR = '[data-settings-modal-root]'

// Why: the shell preventDefaults Escape to stop Radix's instant dismiss, but
// Settings' document handler must still treat that event as unhandled — only
// inner widgets (Selects, menus) preventing Escape should defer the close.
const shellPreventedEscapes = new WeakSet<Event>()

export function markSettingsModalEscapePrevented(event: Event): void {
  shellPreventedEscapes.add(event)
}

export function wasSettingsModalEscapePrevented(event: Event): boolean {
  return shellPreventedEscapes.has(event)
}

/**
 * Closes Settings through the same unsaved-changes check as Escape and the close button. Resolves
 * true once Settings no longer covers the window, false when the user keeps editing.
 */
export async function requestSettingsModalClose(): Promise<boolean> {
  await leaveSettingsThen(
    () => useAppStore.getState().settingsOpen,
    () => useAppStore.getState().closeSettingsPage()
  )
  return !useAppStore.getState().settingsOpen
}
