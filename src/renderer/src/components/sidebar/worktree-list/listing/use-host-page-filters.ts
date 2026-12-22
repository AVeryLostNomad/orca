import { useMemo } from 'react'
import type { ExecutionHostId } from '../../../../../../shared/execution-host/execution-host'
import { sidebarHasActiveFilters } from '../controls/sidebar-filter-actions'
import { scopeFilterStateToHostPage } from './host-page-filter'
import { useSidebarWorktreeFilters } from './use-filters'

/** The sidebar filters narrowed to one host page, whose host never counts as a filter the user set. */
export function useHostPageFilters(hostPageId: ExecutionHostId | undefined) {
  const { filterState, hasFilters, ignorePoppedOut, clearFilters, revealWorkspaceFilters } =
    useSidebarWorktreeFilters()
  const pageFilterState = useMemo(
    () => scopeFilterStateToHostPage(filterState, hostPageId),
    [filterState, hostPageId]
  )
  const pageHasFilters = useMemo(
    () =>
      hostPageId
        ? sidebarHasActiveFilters(
            { ...filterState, visibleWorkspaceHostIds: null, workspaceHostScope: 'all' },
            { ignorePoppedOut }
          )
        : hasFilters,
    [filterState, hasFilters, hostPageId, ignorePoppedOut]
  )
  return {
    filterState: pageFilterState,
    hasFilters: pageHasFilters,
    clearFilters,
    revealWorkspaceFilters
  }
}
