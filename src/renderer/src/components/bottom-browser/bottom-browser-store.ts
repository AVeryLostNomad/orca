import { create } from 'zustand'
import type { BottomBrowserTab } from '../../../../shared/bottom-browser-tabs'
import type { SidebarDrawerState } from '@/store/slices/ui/ui-slice-contract-core'

type BottomBrowserState = {
  tabs: BottomBrowserTab[]
  drawer: SidebarDrawerState
  activeUrl: string | null
  /** Live pages: every listed tab, plus other projects' tabs, so neither reopening nor switching projects reloads them. */
  mountedUrls: string[]
}

export const useBottomBrowserStore = create<BottomBrowserState>(() => ({
  tabs: [],
  drawer: 'closed',
  activeUrl: null,
  mountedUrls: []
}))

function activate(url: string, drawer: SidebarDrawerState): void {
  useBottomBrowserStore.setState({ drawer, activeUrl: url })
}

/** `retainedUrls` are pages hidden from the status bar (another project's tabs) that stay loaded. */
export function setBottomBrowserTabs(tabs: BottomBrowserTab[], retainedUrls: Set<string>): void {
  const urls = new Set(tabs.map((tab) => tab.url))
  useBottomBrowserStore.setState((s) => {
    const kept = s.mountedUrls.filter((url) => urls.has(url) || retainedUrls.has(url))
    // Why: load every listed tab up front so its first open is instant too.
    const added = tabs.map((tab) => tab.url).filter((url) => !kept.includes(url))
    const unchanged = added.length === 0 && kept.length === s.mountedUrls.length
    return {
      tabs,
      mountedUrls: unchanged ? s.mountedUrls : [...kept, ...added],
      activeUrl: s.activeUrl && urls.has(s.activeUrl) ? s.activeUrl : null,
      drawer: s.activeUrl && urls.has(s.activeUrl) ? s.drawer : 'closed'
    }
  })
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
