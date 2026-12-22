import { isTabWindow } from '@/lib/workspace/ownership/window-ownership-identity'
import type { UISlice, UISliceSet } from './ui-slice-contract'

/** The left sidebar is docked, or closed with an overlay drawer that hover or a shortcut can show. */
export function createUiLeftSidebarActions(
  set: UISliceSet
): Pick<
  UISlice,
  | 'sidebarOpen'
  | 'sidebarWidth'
  | 'sidebarDrawer'
  | 'toggleSidebar'
  | 'cycleSidebar'
  | 'setSidebarDrawer'
  | 'setSidebarOpen'
  | 'setSidebarWidth'
> {
  return {
    sidebarOpen: !isTabWindow(),
    sidebarWidth: 280,
    sidebarDrawer: 'closed',
    toggleSidebar: () => set((s) => ({ sidebarOpen: !s.sidebarOpen, sidebarDrawer: 'closed' })),
    cycleSidebar: () =>
      set((s) => {
        if (s.sidebarOpen) {
          return { sidebarOpen: false, sidebarDrawer: 'closed' }
        }
        if (s.sidebarDrawer !== 'closed') {
          return { sidebarOpen: true, sidebarDrawer: 'closed' }
        }
        return { sidebarDrawer: 'held' }
      }),
    setSidebarDrawer: (drawer) =>
      set((s) =>
        // A docked sidebar has no drawer; ignore stray hover timers that fire after docking.
        s.sidebarDrawer === drawer || (drawer !== 'closed' && s.sidebarOpen)
          ? {}
          : { sidebarDrawer: drawer }
      ),
    setSidebarOpen: (open) => set({ sidebarOpen: open, sidebarDrawer: 'closed' }),
    setSidebarWidth: (width) => set({ sidebarWidth: width })
  }
}
