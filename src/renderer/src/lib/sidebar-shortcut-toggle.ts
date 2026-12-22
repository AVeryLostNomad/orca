import { useAppStore } from '@/store'
import { subscribeAppStoreKeys } from '@/store/use-app-store-keys'
import {
  nextToggleBackSidebarState,
  type SidebarShortcutState
} from '../../../shared/sidebar-shortcut-settings'

type Side = 'left' | 'right'
type AppState = ReturnType<typeof useAppStore.getState>

// Set when a shortcut hid a docked sidebar, so the next press re-docks it.
const restoreDocked: Record<Side, boolean> = { left: false, right: false }
let applyingShortcut = false
let unsubscribe: (() => void) | null = null

function readSide(state: AppState, side: Side): SidebarShortcutState {
  return side === 'left'
    ? { open: state.sidebarOpen, drawer: state.sidebarDrawer }
    : { open: state.rightSidebarOpen, drawer: state.rightSidebarDrawer }
}

function readSides(): Record<Side, SidebarShortcutState> {
  const state = useAppStore.getState()
  return { left: readSide(state, 'left'), right: readSide(state, 'right') }
}

function sameSide(a: SidebarShortcutState, b: SidebarShortcutState): boolean {
  return a.open === b.open && a.drawer === b.drawer
}

// A click, hover peek, or any other change makes the remembered docked state stale.
function watchForOtherChanges(): void {
  if (unsubscribe) {
    return
  }
  let previous = readSides()
  unsubscribe = subscribeAppStoreKeys(
    ['sidebarOpen', 'sidebarDrawer', 'rightSidebarOpen', 'rightSidebarDrawer'],
    () => {
      const next = readSides()
      for (const side of ['left', 'right'] as const) {
        if (!applyingShortcut && !sameSide(next[side], previous[side])) {
          restoreDocked[side] = false
        }
      }
      previous = next
    }
  )
}

function applySide(state: AppState, side: Side, next: SidebarShortcutState): void {
  const setOpen = side === 'left' ? state.setSidebarOpen : state.setRightSidebarOpen
  const setDrawer = side === 'left' ? state.setSidebarDrawer : state.setRightSidebarDrawer
  if (next.open || next.drawer === 'closed') {
    setOpen(next.open)
  } else {
    setDrawer(next.drawer)
  }
}

/** Keyboard path for sidebar toggles; clicks keep cycling closed → drawer → docked. */
export function toggleSidebarFromShortcut(side: Side): void {
  const state = useAppStore.getState()
  if (state.settings?.sidebarShortcutTogglesBack !== true) {
    if (side === 'left') {
      state.cycleSidebar()
    } else {
      state.cycleRightSidebar()
    }
    return
  }
  watchForOtherChanges()
  const step = nextToggleBackSidebarState(readSide(state, side), restoreDocked[side])
  applyingShortcut = true
  try {
    applySide(state, side, step.next)
  } finally {
    applyingShortcut = false
  }
  restoreDocked[side] = step.restoreDocked
}
