import { create } from 'zustand'
import type { BottomBrowserTab } from '../../../../shared/bottom-browser-tabs'
import type { SidebarDrawerState } from '@/store/slices/ui/ui-slice-contract-core'

type BottomBrowserState = {
  tabs: BottomBrowserTab[]
  drawer: SidebarDrawerState
  activeUrl: string | null
  /** Pages kept mounted after first open so reopening the drawer never reloads them. */
  mountedUrls: string[]
}

export const useBottomBrowserStore = create<BottomBrowserState>(() => ({
  tabs: [],
  drawer: 'closed',
  activeUrl: null,
  mountedUrls: []
}))

function activate(url: string, drawer: SidebarDrawerState): void {
  useBottomBrowserStore.setState((s) => ({
    drawer,
    activeUrl: url,
    mountedUrls: s.mountedUrls.includes(url) ? s.mountedUrls : [...s.mountedUrls, url]
  }))
}

export function setBottomBrowserTabs(tabs: BottomBrowserTab[]): void {
  const urls = new Set(tabs.map((tab) => tab.url))
  useBottomBrowserStore.setState((s) => ({
    tabs,
    mountedUrls: s.mountedUrls.filter((url) => urls.has(url)),
    activeUrl: s.activeUrl && urls.has(s.activeUrl) ? s.activeUrl : null,
    drawer: s.activeUrl && urls.has(s.activeUrl) ? s.drawer : 'closed'
  }))
}

export function setBottomBrowserDrawer(drawer: SidebarDrawerState): void {
  const { activeUrl, tabs } = useBottomBrowserStore.getState()
  const url = activeUrl ?? tabs[0]?.url
  if (drawer === 'closed' || !url) {
    useBottomBrowserStore.setState({ drawer: 'closed' })
    return
  }
  activate(url, drawer)
}

/** Hovering another tab's button while a drawer is up swaps the page in place. */
export function selectBottomBrowserTab(url: string): void {
  const { drawer } = useBottomBrowserStore.getState()
  if (drawer === 'closed') {
    useBottomBrowserStore.setState({ activeUrl: url })
    return
  }
  activate(url, drawer)
}

/** Button click: hold this tab open, or close it when it is already the held page. */
export function toggleBottomBrowserTab(url: string): void {
  const { drawer, activeUrl } = useBottomBrowserStore.getState()
  if (drawer === 'held' && activeUrl === url) {
    useBottomBrowserStore.setState({ drawer: 'closed' })
    return
  }
  activate(url, 'held')
}

/** Shortcut: close any drawer, else hold the last page (or the first tab). */
export function toggleBottomBrowserDrawer(): void {
  setBottomBrowserDrawer(useBottomBrowserStore.getState().drawer === 'closed' ? 'held' : 'closed')
}
