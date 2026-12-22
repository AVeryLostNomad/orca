import { useMemo, useState } from 'react'
import { appStoreActions } from '@/store/actions'
import {
  LOCAL_EXECUTION_HOST_ID,
  type ExecutionHostId
} from '../../../../shared/execution-host/execution-host'
import type { SidebarHostPage } from './sidebar-host-pages'
import { useSidebarHostPageReveal } from './use-sidebar-host-page-reveal'
import { useSidebarHostPages } from './use-sidebar-host-pages'
import type {
  HostPageScrollRefs,
  SidebarHostPaging
} from './worktree-list/listing/PagedWorktreeList'

const NO_HOST_PAGES: readonly SidebarHostPage[] = []

/** The sidebar's host pages and each page's own scroll memory; local reuses the app-owned refs. */
export function useSidebarHostPaging({
  scrollOffsetRef,
  scrollAnchorRef,
  followsReveals
}: HostPageScrollRefs & {
  /** Off in a popped-out window, which lists its own workspaces across hosts. */
  followsReveals: boolean
}): SidebarHostPaging {
  const { pages, activePage, defaultHostId } = useSidebarHostPages()
  const revealPageId = useSidebarHostPageReveal(
    followsReveals ? pages : NO_HOST_PAGES,
    activePage.id,
    defaultHostId
  )
  const [remotePageScrollRefs] = useState(() => new Map<ExecutionHostId, HostPageScrollRefs>())
  return useMemo(
    () => ({
      pages,
      activePage,
      revealPageId,
      onSelectPage: appStoreActions.setSidebarHostPageId,
      scrollRefsFor: (hostId: ExecutionHostId): HostPageScrollRefs => {
        if (hostId === LOCAL_EXECUTION_HOST_ID) {
          return { scrollOffsetRef, scrollAnchorRef }
        }
        const refs = remotePageScrollRefs.get(hostId) ?? {
          scrollOffsetRef: { current: 0 },
          scrollAnchorRef: { current: null }
        }
        remotePageScrollRefs.set(hostId, refs)
        return refs
      }
    }),
    [activePage, pages, remotePageScrollRefs, revealPageId, scrollAnchorRef, scrollOffsetRef]
  )
}
