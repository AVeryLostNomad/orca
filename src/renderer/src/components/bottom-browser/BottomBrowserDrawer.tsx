import { useCallback, useEffect, useRef } from 'react'
import { ArrowLeft, X } from 'lucide-react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import { useBrowserPageWebviewPartition } from '@/components/browser-pane/host-guest/lifecycle/use-browser-page-webview-partition'
import {
  sidebarDrawerAttributes,
  sidebarDrawerClassName,
  useSidebarDrawerDismissal,
  useSidebarDrawerPhase
} from '@/app-shell/sidebar-drawer'
import { setBottomBrowserDrawer, useBottomBrowserStore } from './bottom-browser-store'
import { useBottomBrowserTabsSync } from './use-bottom-browser-tabs'
import {
  BOTTOM_BROWSER_TOP_GAP,
  MIN_BOTTOM_BROWSER_HEIGHT,
  useBottomBrowserResize
} from './use-bottom-browser-resize'
import { BottomBrowserWebview, type BottomBrowserWebviewHandle } from './BottomBrowserWebview'

const HEADER_BUTTON_CLASS =
  'inline-flex size-6 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-accent hover:text-foreground'

/** Status-bar pages that slide up over the workspace without resizing it. */
export function BottomBrowserDrawer(): React.JSX.Element | null {
  const t = useTranslate()
  useBottomBrowserTabsSync()
  const tabs = useBottomBrowserStore((s) => s.tabs)
  const drawer = useBottomBrowserStore((s) => s.drawer)
  const activeUrl = useBottomBrowserStore((s) => s.activeUrl)
  const mountedUrls = useBottomBrowserStore((s) => s.mountedUrls)
  const partition = useBrowserPageWebviewPartition({
    sessionProfileId: null,
    sessionPartition: null
  })
  const drawerOpen = drawer !== 'closed'
  const phase = useSidebarDrawerPhase(drawerOpen, false)
  useSidebarDrawerDismissal('bottom', drawerOpen, tabs.length > 0)
  const { height, resizing, onResizeStart } = useBottomBrowserResize()

  const handlesRef = useRef(new Map<string, BottomBrowserWebviewHandle>())
  const setHandle = useCallback((url: string, handle: BottomBrowserWebviewHandle | null) => {
    if (handle) {
      handlesRef.current.set(url, handle)
    } else {
      handlesRef.current.delete(url)
    }
  }, [])

  useEffect(() => {
    const handle = activeUrl ? handlesRef.current.get(activeUrl) : undefined
    if (drawer === 'held') {
      // A held drawer is for working in the page; take focus so typing lands there.
      handle?.focus()
    } else if (drawer === 'closed') {
      // Why: a hidden guest that keeps focus would swallow keystrokes meant for the workspace.
      for (const other of handlesRef.current.values()) {
        other.blur()
      }
    }
  }, [activeUrl, drawer])

  if (mountedUrls.length === 0) {
    return null
  }
  const activeTab = tabs.find((tab) => tab.url === activeUrl) ?? null
  const shown = phase !== 'none'

  return (
    <div
      {...sidebarDrawerAttributes('bottom', phase)}
      className={`flex flex-col bg-background ${
        shown
          ? sidebarDrawerClassName('bottom', phase)
          : 'invisible pointer-events-none absolute inset-x-0 bottom-0'
      }`}
      style={{
        height: `min(${height}px, calc(100% - ${BOTTOM_BROWSER_TOP_GAP}px))`,
        minHeight: MIN_BOTTOM_BROWSER_HEIGHT
      }}
    >
      <div
        aria-hidden
        className="absolute inset-x-0 -top-1 z-10 h-2 cursor-ns-resize"
        onPointerDown={onResizeStart}
      />
      <div className="flex h-8 shrink-0 items-center gap-1 border-b border-border bg-[var(--bg-titlebar,var(--card))] px-2 text-xs">
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              className={HEADER_BUTTON_CLASS}
              aria-label={t('bottomBrowser.backToStart', 'Back to start page')}
              onClick={() => (activeUrl ? handlesRef.current.get(activeUrl)?.goHome() : undefined)}
            >
              <ArrowLeft className="size-3.5" />
            </button>
          </TooltipTrigger>
          <TooltipContent side="top" sideOffset={6}>
            {t('bottomBrowser.backToStart', 'Back to start page')}
          </TooltipContent>
        </Tooltip>
        <span className="min-w-0 flex-1 truncate font-medium text-foreground">
          {activeTab?.title}
        </span>
        <button
          type="button"
          className={HEADER_BUTTON_CLASS}
          aria-label={t('bottomBrowser.close', 'Close')}
          onClick={() => setBottomBrowserDrawer('closed')}
        >
          <X className="size-3.5" />
        </button>
      </div>
      {/* Why: a guest page under the cursor would swallow the drag's pointer moves. */}
      <div className={`relative min-h-0 flex-1 ${resizing ? 'pointer-events-none' : ''}`}>
        {mountedUrls.map((url) => (
          <BottomBrowserWebview
            key={`${partition}\n${url}`}
            url={url}
            partition={partition}
            visible={url === activeUrl}
            handleRef={setHandle}
          />
        ))}
      </div>
    </div>
  )
}
