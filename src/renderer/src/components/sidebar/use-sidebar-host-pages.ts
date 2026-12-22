import { useMemo } from 'react'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import {
  getSettingsFocusedExecutionHostId,
  type ExecutionHostId
} from '../../../../shared/execution-host/execution-host'
import { EMPTY_PROJECT_GROUPS } from './worktree-list/viewport/viewport-props'
import { getVisibleSidebarHostIdSet } from '../../../../shared/sidebar-list/hosts/host-filtering'
import { useSidebarHostScopeOptions } from './worktree-list/controls/use-sidebar-host-scope-options'
import {
  buildSidebarHostPages,
  collectSidebarContentHostIds,
  resolveActiveSidebarHostPage,
  type SidebarHostPage
} from './sidebar-host-pages'

export function useSidebarHostPages(): {
  pages: SidebarHostPage[]
  activePage: SidebarHostPage
  /** The row pipeline's host for rows that record none; pages attribute rows the same way. */
  defaultHostId: ExecutionHostId
} {
  const { hostOptions } = useSidebarHostScopeOptions()
  const workspaceHostOrder = useAppStoreKey('workspaceHostOrder')
  const repos = useAppStoreKey('repos')
  const projectGroups = useAppStoreKey('projectGroups', (groups) => groups ?? EMPTY_PROJECT_GROUPS)
  const folderWorkspaces = useAppStoreKey('folderWorkspaces')
  const worktreesByRepo = useAppStoreKey('worktreesByRepo')
  const defaultHostId = useAppStoreKey('settings', getSettingsFocusedExecutionHostId)
  const visibleWorkspaceHostIds = useAppStoreKey('visibleWorkspaceHostIds')
  const workspaceHostScope = useAppStoreKey('workspaceHostScope')
  const requestedHostId = useAppStoreKey('sidebarHostPageId')

  // Why a joined key: worktree churn rebuilds the set, but pages only move when a host gains/loses rows.
  const contentHostKey = useMemo(
    () =>
      [
        ...collectSidebarContentHostIds({
          repos,
          projectGroups,
          folderWorkspaces,
          worktreesByRepo,
          defaultHostId
        })
      ]
        .sort()
        .join('\n'),
    [defaultHostId, folderWorkspaces, projectGroups, repos, worktreesByRepo]
  )
  const pages = useMemo(
    () =>
      buildSidebarHostPages({
        hostOptions,
        workspaceHostOrder,
        contentHostIds: new Set(
          contentHostKey ? (contentHostKey.split('\n') as SidebarHostPage['id'][]) : []
        ),
        visibleHostIdSet: getVisibleSidebarHostIdSet(visibleWorkspaceHostIds, workspaceHostScope)
      }),
    [contentHostKey, hostOptions, visibleWorkspaceHostIds, workspaceHostOrder, workspaceHostScope]
  )
  const activePage = useMemo(
    () => resolveActiveSidebarHostPage(pages, requestedHostId),
    [pages, requestedHostId]
  )
  return { pages, activePage, defaultHostId }
}
