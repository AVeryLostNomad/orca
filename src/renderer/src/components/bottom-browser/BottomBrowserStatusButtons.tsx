import { Globe } from 'lucide-react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useShortcutLabel } from '@/lib/keyboard/useShortcutLabel'
import {
  cancelSidebarDrawerHoverOpen,
  scheduleSidebarDrawerHoverOpen,
  sidebarDrawerToggleAttributes
} from '@/app-shell/sidebar-drawer'
import {
  selectBottomBrowserTab,
  toggleBottomBrowserTab,
  useBottomBrowserStore
} from './bottom-browser-store'

/** One status-bar button per bottom browser page: hover peeks it, click holds it open. */
export function BottomBrowserStatusButtons(): React.JSX.Element | null {
  const tabs = useBottomBrowserStore((s) => s.tabs)
  const drawer = useBottomBrowserStore((s) => s.drawer)
  const activeUrl = useBottomBrowserStore((s) => s.activeUrl)
  const shortcut = useShortcutLabel('bottomBrowser.toggle')
  if (tabs.length === 0) {
    return null
  }
  return (
    <div className="absolute left-1/2 top-1/2 z-10 flex -translate-x-1/2 -translate-y-1/2 items-center gap-1 rounded bg-[var(--bg-titlebar,var(--card))] px-1">
      {tabs.map((tab, index) => {
        const active = drawer !== 'closed' && tab.url === activeUrl
        return (
          <Tooltip key={tab.url}>
            <TooltipTrigger asChild>
              <button
                type="button"
                {...sidebarDrawerToggleAttributes('bottom')}
                aria-pressed={active}
                className={`inline-flex max-w-48 items-center gap-1 rounded px-1.5 py-0.5 transition-colors ${
                  active
                    ? 'bg-accent text-foreground'
                    : 'text-muted-foreground hover:bg-accent/70 hover:text-foreground'
                }`}
                onPointerEnter={() => {
                  selectBottomBrowserTab(tab.url)
                  scheduleSidebarDrawerHoverOpen('bottom')
                }}
                onPointerLeave={() => cancelSidebarDrawerHoverOpen('bottom')}
                onClick={() => toggleBottomBrowserTab(tab.url)}
              >
                <Globe className="size-3 shrink-0" />
                <span className="truncate">{tab.title}</span>
              </button>
            </TooltipTrigger>
            <TooltipContent side="top" sideOffset={6}>
              {index === 0 && shortcut ? `${tab.url} (${shortcut})` : tab.url}
            </TooltipContent>
          </Tooltip>
        )
      })}
    </div>
  )
}
