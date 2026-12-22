import React, { useRef, useState } from 'react'
import { AlertTriangle, Loader2, ServerOff } from 'lucide-react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import {
  LOCAL_EXECUTION_HOST_ID,
  type ExecutionHostId
} from '../../../../shared/execution-host/execution-host'
import type { SidebarHostPage } from './sidebar-host-pages'
import { getHostHeaderDetail } from './worktree-list/rows/host-header-detail'
import { VmStateIcon } from './workspace-card/surface/WorktreeCardVmStateBadge'
import { SidebarHostMenu } from './worktree-list/rows/HostSectionHeaderMenu'

export function getSidebarHostPagePanelId(hostId: ExecutionHostId): string {
  return `sidebar-host-page-${encodeURIComponent(hostId)}`
}

function getHostPageTitle(
  page: SidebarHostPage,
  sectionKind: 'projects' | 'workspaces',
  t: Translate
): string {
  if (page.id !== LOCAL_EXECUTION_HOST_ID) {
    return page.label
  }
  return sectionKind === 'projects'
    ? t('dashboard.sidebar.localProjects', 'Local Projects')
    : t('dashboard.sidebar.localWorkspaces', 'Local Workspaces')
}

function getHostPageStatusIcon(page: SidebarHostPage): React.JSX.Element | null {
  if (page.vmState) {
    return <VmStateIcon state={page.vmState} sizeClassName="size-3" />
  }
  if (page.health === 'connecting') {
    return <Loader2 className="size-3 shrink-0 animate-spin text-muted-foreground" />
  }
  if (
    page.health === 'blocked' ||
    page.health === 'error' ||
    page.connectionStatus === 'auth-failed'
  ) {
    return <AlertTriangle className="size-3 shrink-0 text-destructive" />
  }
  if (page.health === 'disconnected' || page.health === 'suspended') {
    return <ServerOff className="size-3 shrink-0 text-muted-foreground/80" />
  }
  // Healthy is the silent default.
  return null
}

function getHostPageStatus(
  page: SidebarHostPage,
  t: Translate
): { icon: React.JSX.Element; text: string } | null {
  const icon = getHostPageStatusIcon(page)
  if (!icon) {
    return null
  }
  return {
    icon,
    text:
      page.health === 'connecting'
        ? t('dashboard.sidebar.hostConnecting', 'Connecting…')
        : page.health === 'error' && page.connectionStatus !== 'auth-failed'
          ? (page.failureReason ?? t('dashboard.sidebar.hostUnreachable', 'Unreachable'))
          : (getHostHeaderDetail(page, t)?.text ?? page.label)
  }
}

function SidebarHostPagePips({
  pages,
  activePageId,
  sectionKind,
  onSelectPage
}: {
  pages: readonly SidebarHostPage[]
  activePageId: ExecutionHostId
  sectionKind: 'projects' | 'workspaces'
  onSelectPage: (hostId: ExecutionHostId) => void
}): React.JSX.Element {
  const t = useTranslate()
  const tabRefs = useRef(new Map<ExecutionHostId, HTMLButtonElement>())
  const activeIndex = pages.findIndex((page) => page.id === activePageId)
  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>): void => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
    const next = pages[activeIndex + step]
    if (!step || !next) {
      return
    }
    event.preventDefault()
    onSelectPage(next.id)
    tabRefs.current.get(next.id)?.focus()
  }
  return (
    <div
      role="tablist"
      aria-label={t('dashboard.sidebar.hostPages', 'Hosts')}
      className="flex shrink-0 items-center"
      onKeyDown={handleKeyDown}
    >
      {pages.map((page) => {
        const active = page.id === activePageId
        const title = getHostPageTitle(page, sectionKind, t)
        const attention = page.health === 'blocked' || page.health === 'error'
        return (
          <Tooltip key={page.id}>
            <TooltipTrigger asChild>
              <button
                ref={(element) => {
                  if (element) {
                    tabRefs.current.set(page.id, element)
                  } else {
                    tabRefs.current.delete(page.id)
                  }
                }}
                type="button"
                role="tab"
                aria-selected={active}
                aria-controls={getSidebarHostPagePanelId(page.id)}
                aria-label={title}
                tabIndex={active ? 0 : -1}
                className="group/pip flex h-5 items-center rounded-sm px-[3px] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                onClick={() => onSelectPage(page.id)}
              >
                <span
                  className={cn(
                    'block h-1.5 rounded-full transition-[width,background-color] duration-300 ease-out motion-reduce:transition-none',
                    active
                      ? 'w-3.5 bg-foreground/70'
                      : attention
                        ? 'w-1.5 bg-destructive/60 group-hover/pip:bg-destructive/80'
                        : 'w-1.5 bg-muted-foreground/35 group-hover/pip:bg-muted-foreground/70'
                  )}
                />
              </button>
            </TooltipTrigger>
            <TooltipContent side="bottom" sideOffset={6}>
              {title}
            </TooltipContent>
          </Tooltip>
        )
      })}
    </div>
  )
}

/** The Projects header's parts for the paged host sidebars: the host's name, its status, page pips and host menu. */
export type SidebarHostPageTitleProps = {
  pages: readonly SidebarHostPage[]
  activePage: SidebarHostPage
  sectionKind: 'projects' | 'workspaces'
  onSelectPage: (hostId: ExecutionHostId) => void
}

/** Null while one local page leaves the section's own title in place. */
export function getSidebarHostPageTitle(
  {
    pages,
    activePage,
    sectionKind
  }: Pick<SidebarHostPageTitleProps, 'pages' | 'activePage' | 'sectionKind'>,
  t: Translate
): string | null {
  return pages.length > 1 || activePage.id !== LOCAL_EXECUTION_HOST_ID
    ? getHostPageTitle(activePage, sectionKind, t)
    : null
}

/** Slides in from the side the new page came from, matching the pager. */
export function SidebarHostPageTitleText({
  title,
  pageId,
  pageIndex
}: {
  title: string
  pageId: ExecutionHostId
  pageIndex: number
}): React.JSX.Element {
  const [motion, setMotion] = useState<{
    pageId: ExecutionHostId
    index: number
    enterClass: string | null
  }>({ pageId, index: pageIndex, enterClass: null })
  if (motion.pageId !== pageId) {
    setMotion({
      pageId,
      index: pageIndex,
      enterClass: pageIndex < motion.index ? 'slide-in-from-left-2' : 'slide-in-from-right-2'
    })
  }
  return (
    <span
      key={pageId}
      className={cn(
        'inline-block max-w-full truncate align-bottom',
        motion.pageId === pageId &&
          motion.enterClass &&
          `animate-in fade-in-0 duration-300 motion-reduce:animate-none ${motion.enterClass}`
      )}
    >
      {title}
    </span>
  )
}

export function SidebarHostPageStatus({
  activePage
}: Pick<SidebarHostPageTitleProps, 'activePage'>): React.JSX.Element | null {
  const t = useTranslate()
  const status = activePage.id === LOCAL_EXECUTION_HOST_ID ? null : getHostPageStatus(activePage, t)
  return status ? (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="relative inline-flex shrink-0 pl-2" aria-label={status.text}>
          {status.icon}
        </span>
      </TooltipTrigger>
      <TooltipContent side="bottom" sideOffset={6}>
        {status.text}
      </TooltipContent>
    </Tooltip>
  ) : null
}

export function SidebarHostPageControls({
  pages,
  activePage,
  sectionKind,
  onSelectPage
}: SidebarHostPageTitleProps): React.JSX.Element {
  return (
    <div className="relative flex shrink-0 items-center gap-0.5 empty:hidden">
      {pages.length > 1 ? (
        <SidebarHostPagePips
          pages={pages}
          activePageId={activePage.id}
          sectionKind={sectionKind}
          onSelectPage={onSelectPage}
        />
      ) : null}
      {activePage.id === LOCAL_EXECUTION_HOST_ID ? null : <SidebarHostMenu host={activePage} />}
    </div>
  )
}
