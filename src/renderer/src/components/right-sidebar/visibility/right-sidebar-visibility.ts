import type { AppState } from '@/store/types'
import { getIndexedRepoMap } from '@/store/repos/repository-catalog-index'
import { getIndexedWorktreeMap } from '@/store/slices/worktrees/listing/worktree-catalog-index'
import { isFolderRepo } from '../../../../../shared/repository/repo-kind'
import { selectWorktreesByRepo } from '@/store/workspaces/catalog/workspace-record-fields'
import { selectWorktreeCreationSurfaceShown } from '@/lib/workspace/creation/worktree-creation-surface'

type ActiveView = AppState['activeView']

const RIGHT_SIDEBAR_SUPPRESSED_VIEWS = new Set<ActiveView>([
  'settings',
  'tasks',
  'activity',
  'automations',
  'space',
  'skills',
  'artifacts',
  'mobile',
  'plugins'
])

export function canShowRightSidebarForView(activeView: ActiveView): boolean {
  return !RIGHT_SIDEBAR_SUPPRESSED_VIEWS.has(activeView)
}

/** Docked or peeking as a drawer: either way the panels render and need live data. */
export function isRightSidebarShown(
  state: Pick<AppState, 'rightSidebarOpen'> & Partial<Pick<AppState, 'rightSidebarDrawer'>>
): boolean {
  return state.rightSidebarOpen || (state.rightSidebarDrawer ?? 'closed') !== 'closed'
}

/** Revealing a specific tab also needs the workspace layout, not the creation surface. */
export function canRevealRightSidebar(layout: {
  activeView: ActiveView
  creationLayoutActive: boolean
}): boolean {
  return !layout.creationLayoutActive && canShowRightSidebarForView(layout.activeView)
}

/** Workspace and creation surfaces have no titlebar strip, so the closed sidebar needs its own toggle there. */
export function showsFloatingRightSidebarToggle(layout: {
  activeView: ActiveView
  workspaceChromeActive: boolean
  creationLayoutActive: boolean
  rightSidebarOpen: boolean
}): boolean {
  return (
    (layout.workspaceChromeActive || layout.creationLayoutActive) &&
    !layout.rightSidebarOpen &&
    canShowRightSidebarForView(layout.activeView)
  )
}

/** Whether the open sidebar's shown tab can be read: creation publishes none, so only one published before it counts there. */
export function selectRightSidebarPanelsShown(
  state: Pick<AppState, 'rightSidebarOpen' | 'rightSidebarEffectiveTab'> &
    Partial<Pick<AppState, 'rightSidebarDrawer'>> &
    Parameters<typeof selectWorktreeCreationSurfaceShown>[0]
): boolean {
  return (
    isRightSidebarShown(state) &&
    !(selectWorktreeCreationSurfaceShown(state) && state.rightSidebarEffectiveTab === null)
  )
}

export function rightSidebarShowsPullRequestData(
  state: Pick<
    AppState,
    | 'activeView'
    | 'activeWorktreeId'
    | 'repos'
    | 'rightSidebarOpen'
    | 'rightSidebarTab'
    | 'worktreesByRepo'
  > &
    Partial<Pick<AppState, 'rightSidebarDrawer'>>
): boolean {
  if (
    !canShowRightSidebarForView(state.activeView) ||
    !isRightSidebarShown(state) ||
    (state.rightSidebarTab !== 'checks' && state.rightSidebarTab !== 'source-control')
  ) {
    return false
  }

  const activeWorktree = state.activeWorktreeId
    ? getIndexedWorktreeMap(selectWorktreesByRepo(state)).get(state.activeWorktreeId)
    : undefined
  const activeRepo = activeWorktree
    ? getIndexedRepoMap(state.repos).get(activeWorktree.repoId)
    : null
  const hasMultiRepoGitMembers =
    Boolean(activeWorktree?.taskFolderRoot) &&
    (activeWorktree?.taskFolderMembers?.some((member) => member.kind === 'git') ?? false)
  if (!activeRepo || (isFolderRepo(activeRepo) && !hasMultiRepoGitMembers)) {
    return false
  }

  return true
}
