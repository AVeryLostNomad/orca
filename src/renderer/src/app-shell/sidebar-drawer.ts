import { useEffect, useState } from 'react'
import { useAppStore } from '@/store'
import { useAppStoreFields, useAppStoreKey } from '@/store/use-app-store-keys'
import type { AppState } from '@/store/types'
import type { SidebarDrawerState } from '@/store/slices/ui/ui-slice-contract-core'
import { hasVisibleOverlay } from '@/lib/overlay-interaction/visible-overlay'
import { selectRailPageHidesWorkspaceList } from '@/components/app-rail/app-rail-layout'
import {
  setBottomBrowserDrawer,
  useBottomBrowserStore
} from '@/components/bottom-browser/bottom-browser-store'

export type SidebarDrawerSide = 'left' | 'right' | 'bottom'
/** open: shown and interactive. closing: playing the exit animation. none: not rendered as a drawer. */
export type SidebarDrawerPhase = 'open' | 'closing' | 'none'

// Why: a short open delay keeps a pointer passing over the toggle from flashing the drawer.
const HOVER_OPEN_DELAY_MS = 120
// Why: a brief grace period forgives a pointer that clips the drawer edge and comes straight back.
const HOVER_CLOSE_DELAY_MS = 150
// Keep in sync with the sidebar-drawer-exit animations in main.css.
const DRAWER_EXIT_MS = 160

const DRAWER_ATTRIBUTE = 'data-sidebar-drawer'
const DRAWER_TOGGLE_ATTRIBUTE = 'data-sidebar-drawer-toggle'

// Portaled menus, popovers and dialogs opened from inside the drawer render outside its DOM subtree.
const DRAWER_OWNED_PORTAL_SELECTOR =
  '[data-radix-popper-content-wrapper], [role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]'

type Rect = { left: number; top: number; right: number; bottom: number }

const DOCKED_KEYS = [
  'sidebarOpen',
  'rightSidebarOpen',
  'activeView',
  'settings',
  'appRailIntroStage'
] as const satisfies readonly (keyof AppState)[]

type SideBinding = {
  isDocked: (state: Pick<AppState, (typeof DOCKED_KEYS)[number]>) => boolean
  getDrawer: (state: AppState) => SidebarDrawerState
  setDrawer: (drawer: SidebarDrawerState) => void
}

const SIDES: Record<SidebarDrawerSide, SideBinding> = {
  left: {
    // A rail page keeps its list inert, so there is nothing to peek at.
    isDocked: (s) => s.sidebarOpen || selectRailPageHidesWorkspaceList(s),
    getDrawer: (s) => s.sidebarDrawer,
    setDrawer: (drawer) => useAppStore.getState().setSidebarDrawer(drawer)
  },
  right: {
    isDocked: (s) => s.rightSidebarOpen,
    getDrawer: (s) => s.rightSidebarDrawer,
    setDrawer: (drawer) => useAppStore.getState().setRightSidebarDrawer(drawer)
  },
  // The bottom browser is only ever a drawer; it never docks.
  bottom: {
    isDocked: () => false,
    getDrawer: () => useBottomBrowserStore.getState().drawer,
    setDrawer: setBottomBrowserDrawer
  }
}

type TimerMap = Record<SidebarDrawerSide, ReturnType<typeof setTimeout> | null>
const openTimers: TimerMap = { left: null, right: null, bottom: null }
const closeTimers: TimerMap = { left: null, right: null, bottom: null }
let lastPointer: { x: number; y: number } | null = null

function clearTimer(timers: TimerMap, side: SidebarDrawerSide): void {
  const timer = timers[side]
  if (timer !== null) {
    clearTimeout(timer)
    timers[side] = null
  }
}

/** Overlay classes for a drawer phase; the drawer slides over content instead of resizing it. */
export function sidebarDrawerClassName(side: SidebarDrawerSide, phase: SidebarDrawerPhase): string {
  if (phase === 'none') {
    return ''
  }
  const placement =
    side === 'left'
      ? 'inset-y-0 left-0 border-r border-border'
      : side === 'right'
        ? // Why a fill: the shell frame paints the docked sidebar's chrome, but nothing is behind a drawer.
          'inset-y-0 right-0 border-l border-border bg-shell-frame'
        : 'inset-x-0 bottom-0 border-t border-border'
  const motion =
    phase === 'open'
      ? `sidebar-drawer-enter-${side}`
      : `sidebar-drawer-exit-${side} pointer-events-none`
  return `absolute z-40 shadow-2xl ${placement} ${motion}`
}

/** Marks the drawer box for region hit-testing; only an interactive drawer counts. */
export function sidebarDrawerAttributes(
  side: SidebarDrawerSide,
  phase: SidebarDrawerPhase
): Record<string, string> {
  return phase === 'open' ? { [DRAWER_ATTRIBUTE]: side } : {}
}

export function sidebarDrawerToggleAttributes(side: SidebarDrawerSide): Record<string, string> {
  return { [DRAWER_TOGGLE_ATTRIBUTE]: side }
}

/**
 * Keeps the drawer rendered through its exit animation. Docking skips the exit: the panel
 * simply takes its docked place.
 */
export function useSidebarDrawerPhase(drawerOpen: boolean, docked: boolean): SidebarDrawerPhase {
  const [closing, setClosing] = useState(false)
  const [wasOpen, setWasOpen] = useState(drawerOpen)
  // Derive the exit phase during render so the drawer never paints a frame unmounted.
  if (wasOpen !== drawerOpen) {
    setWasOpen(drawerOpen)
    setClosing(!drawerOpen && !docked)
  } else if (closing && docked) {
    setClosing(false)
  }

  useEffect(() => {
    if (!closing) {
      return
    }
    const timer = setTimeout(() => setClosing(false), DRAWER_EXIT_MS)
    return () => clearTimeout(timer)
  }, [closing])

  return drawerOpen ? 'open' : closing ? 'closing' : 'none'
}

/**
 * The drawer's resting box, ignoring the slide transform.
 * Why: hit-testing the animated element made the toggle slide out from under the pointer,
 * which read as a leave and closed the drawer in a loop.
 */
function getDrawerRestingRect(drawer: HTMLElement): Rect | null {
  const parent = drawer.offsetParent
  if (!(parent instanceof HTMLElement)) {
    return null
  }
  const parentRect = parent.getBoundingClientRect()
  const left = parentRect.left + drawer.offsetLeft
  const top = parentRect.top + drawer.offsetTop
  return { left, top, right: left + drawer.offsetWidth, bottom: top + drawer.offsetHeight }
}

/** Bounding box of the drawer and its toggles, so the gap between them counts as inside. */
function getDrawerRegion(side: SidebarDrawerSide): Rect | null {
  const drawer = document.querySelector(`[${DRAWER_ATTRIBUTE}="${side}"]`)
  const drawerRect = drawer instanceof HTMLElement ? getDrawerRestingRect(drawer) : null
  if (!drawerRect) {
    return null
  }
  let region = drawerRect
  for (const toggle of document.querySelectorAll(`[${DRAWER_TOGGLE_ATTRIBUTE}="${side}"]`)) {
    if (!(toggle instanceof HTMLElement) || drawer?.contains(toggle)) {
      continue
    }
    const toggleRect = toggle.getBoundingClientRect()
    if (toggleRect.width === 0 && toggleRect.height === 0) {
      continue
    }
    region = {
      left: Math.min(region.left, toggleRect.left),
      top: Math.min(region.top, toggleRect.top),
      right: Math.max(region.right, toggleRect.right),
      bottom: Math.max(region.bottom, toggleRect.bottom)
    }
  }
  return region
}

function isPointInDrawerRegion(side: SidebarDrawerSide, x: number, y: number): boolean {
  const region = getDrawerRegion(side)
  return (
    region !== null && x >= region.left && x < region.right && y >= region.top && y < region.bottom
  )
}

function isLastPointerInDrawerRegion(side: SidebarDrawerSide): boolean {
  return lastPointer !== null && isPointInDrawerRegion(side, lastPointer.x, lastPointer.y)
}

/** Pointer entered a sidebar toggle: peek the collapsed sidebar as an overlay drawer. */
export function scheduleSidebarDrawerHoverOpen(side: SidebarDrawerSide): void {
  const binding = SIDES[side]
  const state = useAppStore.getState()
  if (
    binding.isDocked(state) ||
    binding.getDrawer(state) !== 'closed' ||
    openTimers[side] !== null
  ) {
    return
  }
  openTimers[side] = setTimeout(() => {
    openTimers[side] = null
    const latest = useAppStore.getState()
    // A click during the delay may already have held or docked the sidebar.
    if (!binding.isDocked(latest) && binding.getDrawer(latest) === 'closed') {
      binding.setDrawer('hover')
    }
  }, HOVER_OPEN_DELAY_MS)
}

/** Pointer left the toggle before the drawer opened: drop the pending peek. Once open, the region decides. */
export function cancelSidebarDrawerHoverOpen(side: SidebarDrawerSide): void {
  clearTimer(openTimers, side)
}

/**
 * Keep the drawer open while the pointer is within its box; clicks and typing inside never dismiss it.
 * A hover drawer closes when the pointer leaves the box. A held drawer (shortcut/click) closes on an
 * outside click or a workspace switch made from outside it. Escape closes either.
 */
export function useSidebarDrawerDismissal(
  side: SidebarDrawerSide,
  drawerOpen: boolean,
  sidebarAvailable: boolean
): void {
  const binding = SIDES[side]
  const activeWorktreeId = useAppStoreKey('activeWorktreeId')
  const docked = useAppStoreFields(DOCKED_KEYS, binding.isDocked)

  useEffect(() => {
    // Docking, or a view without this sidebar, retires any drawer state left behind.
    if ((docked || !sidebarAvailable) && binding.getDrawer(useAppStore.getState()) !== 'closed') {
      binding.setDrawer('closed')
    }
  }, [binding, docked, sidebarAvailable])

  useEffect(() => {
    // Why: a keyboard workspace switch finishes a held drawer's job; one made with the pointer inside does not.
    if (
      binding.getDrawer(useAppStore.getState()) === 'held' &&
      !isLastPointerInDrawerRegion(side)
    ) {
      binding.setDrawer('closed')
    }
  }, [activeWorktreeId, binding, side])

  useEffect(() => {
    // Why: a shortcut-opened drawer needs a current pointer position before the pointer next moves.
    const trackPointer = (event: PointerEvent): void => {
      lastPointer = { x: event.clientX, y: event.clientY }
    }
    window.addEventListener('pointermove', trackPointer, { capture: true, passive: true })
    return () => window.removeEventListener('pointermove', trackPointer, { capture: true })
  }, [])

  useEffect(() => {
    if (!drawerOpen) {
      return
    }

    const closeHoverDrawerIfPointerOutside = (): void => {
      if (
        binding.getDrawer(useAppStore.getState()) === 'hover' &&
        !isLastPointerInDrawerRegion(side) &&
        !hasVisibleOverlay()
      ) {
        binding.setDrawer('closed')
      }
    }

    const onPointerMove = (event: PointerEvent): void => {
      if (binding.getDrawer(useAppStore.getState()) !== 'hover') {
        return
      }
      // A pressed button means a drag (resize, selection) that started inside; settle on release.
      if (event.buttons !== 0 || isPointInDrawerRegion(side, event.clientX, event.clientY)) {
        clearTimer(closeTimers, side)
        return
      }
      if (closeTimers[side] === null) {
        closeTimers[side] = setTimeout(() => {
          closeTimers[side] = null
          closeHoverDrawerIfPointerOutside()
        }, HOVER_CLOSE_DELAY_MS)
      }
    }

    const onPointerDown = (event: PointerEvent): void => {
      const target = event.target instanceof Element ? event.target : null
      if (
        isPointInDrawerRegion(side, event.clientX, event.clientY) ||
        target?.closest(`[${DRAWER_TOGGLE_ATTRIBUTE}="${side}"]`) ||
        target?.closest(DRAWER_OWNED_PORTAL_SELECTOR)
      ) {
        return
      }
      binding.setDrawer('closed')
    }

    const onKeyDown = (event: KeyboardEvent): void => {
      // Let an open menu or dialog consume Escape first.
      if (event.key !== 'Escape' || event.defaultPrevented || hasVisibleOverlay()) {
        return
      }
      binding.setDrawer('closed')
    }

    window.addEventListener('pointermove', onPointerMove, true)
    document.addEventListener('pointerdown', onPointerDown, true)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('pointermove', onPointerMove, true)
      document.removeEventListener('pointerdown', onPointerDown, true)
      window.removeEventListener('keydown', onKeyDown)
      clearTimer(closeTimers, side)
    }
  }, [binding, drawerOpen, side])

  useEffect(
    () => () => {
      clearTimer(openTimers, side)
      clearTimer(closeTimers, side)
    },
    [side]
  )
}
