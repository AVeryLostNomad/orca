import React from 'react'
import type { VirtualizedScrollAnchor } from '@/lib/list-interaction/virtualized-scrolling/useVirtualizedScrollAnchor'
import type { ExecutionHostId } from '../../../../../../shared/execution-host/execution-host'
import type { SidebarHostPage } from '../../sidebar-host-pages'
import { SidebarHostPager } from '../../SidebarHostPager'
import WorktreeList from './WorktreeList'

export type HostPageScrollRefs = {
  scrollOffsetRef: React.MutableRefObject<number>
  scrollAnchorRef: React.MutableRefObject<VirtualizedScrollAnchor>
}

export type SidebarHostPaging = {
  pages: readonly SidebarHostPage[]
  activePage: SidebarHostPage
  /** The page that owns the pending reveal; the others leave it alone. */
  revealPageId: ExecutionHostId
  onSelectPage: (hostId: ExecutionHostId) => void
  scrollRefsFor: (hostId: ExecutionHostId) => HostPageScrollRefs
}

/** One list per host page; without paging, one list spans every visible host. */
export default function PagedWorktreeList({
  hostPaging,
  onViewportPendingChange,
  onRevealReady,
  projectsCollapseTarget,
  ...listProps
}: React.ComponentProps<typeof WorktreeList> & {
  hostPaging?: SidebarHostPaging
}): React.JSX.Element {
  if (!hostPaging) {
    return (
      <WorktreeList
        {...listProps}
        onViewportPendingChange={onViewportPendingChange}
        onRevealReady={onRevealReady}
        projectsCollapseTarget={projectsCollapseTarget}
      />
    )
  }
  return (
    <SidebarHostPager
      pages={hostPaging.pages}
      activePageId={hostPaging.activePage.id}
      onActivePageChange={hostPaging.onSelectPage}
      renderPage={(page, active) => (
        <WorktreeList
          {...listProps}
          {...hostPaging.scrollRefsFor(page.id)}
          hostPageId={page.id}
          isActivePage={active}
          consumesReveals={active && page.id === hostPaging.revealPageId}
          // The gate and the Projects header follow the page on screen.
          onViewportPendingChange={active ? onViewportPendingChange : undefined}
          onRevealReady={active ? onRevealReady : undefined}
          projectsCollapseTarget={active ? projectsCollapseTarget : null}
        />
      )}
    />
  )
}
