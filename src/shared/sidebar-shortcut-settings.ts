export type SidebarShortcutSettings = {
  /** When on, sidebar toggle shortcuts return to the prior state instead of stepping closed → drawer → docked like a click. */
  sidebarShortcutTogglesBack?: boolean
}

export type SidebarShortcutState = { open: boolean; drawer: 'closed' | 'held' | 'hover' }

/** Toggle-back step: hide a visible sidebar, re-dock one a shortcut hid from docked, otherwise peek the drawer. */
export function nextToggleBackSidebarState(
  current: SidebarShortcutState,
  restoreDocked: boolean
): { next: SidebarShortcutState; restoreDocked: boolean } {
  if (current.open) {
    return { next: { open: false, drawer: 'closed' }, restoreDocked: true }
  }
  if (current.drawer !== 'closed') {
    return { next: { open: false, drawer: 'closed' }, restoreDocked: false }
  }
  return restoreDocked
    ? { next: { open: true, drawer: 'closed' }, restoreDocked: false }
    : { next: { open: false, drawer: 'held' }, restoreDocked: false }
}
