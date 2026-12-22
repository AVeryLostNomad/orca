import { useEffect, useMemo } from 'react'
import { useAppStore } from '@/store'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { appStoreActions } from '@/store/actions'
import type { ExecutionHostId } from '../../../../shared/execution-host/execution-host'
import type { SidebarHostPage } from './sidebar-host-pages'
import { getSidebarRevealTargetHostIds, resolveSidebarRevealPageId } from './sidebar-reveal-host'

const getAppStoreState = (): ReturnType<typeof useAppStore.getState> => useAppStore.getState()

/**
 * Slides the pager to the page that owns a pending sidebar reveal and returns that page, so
 * only it consumes the reveal — a page that cannot show the target would otherwise drop it.
 */
export function useSidebarHostPageReveal(
  pages: readonly SidebarHostPage[],
  activePageId: ExecutionHostId,
  defaultHostId: ExecutionHostId
): ExecutionHostId {
  const pendingRevealWorktree = useAppStoreKey('pendingRevealWorktree')
  const pendingRevealSidebarRow = useAppStoreKey('pendingRevealSidebarRow')
  const setSidebarHostPageId = appStoreActions.setSidebarHostPageId
  const revealPageId = useMemo(() => {
    const reveal = pendingRevealWorktree ?? pendingRevealSidebarRow
    if (!reveal) {
      return activePageId
    }
    return resolveSidebarRevealPageId(
      pages,
      activePageId,
      getSidebarRevealTargetHostIds(getAppStoreState(), reveal, defaultHostId)
    )
  }, [activePageId, defaultHostId, pages, pendingRevealSidebarRow, pendingRevealWorktree])
  useEffect(() => {
    if (revealPageId !== activePageId) {
      setSidebarHostPageId(revealPageId)
    }
  }, [activePageId, revealPageId, setSidebarHostPageId])
  return revealPageId
}
