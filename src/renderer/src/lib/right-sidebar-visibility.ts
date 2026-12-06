import type { AppState } from '@/store/types'
import { getIndexedRepoMap, getIndexedWorktreeMap } from '@/store/worktree-repo-index'
import { isFolderRepo } from '../../../shared/repo-kind'
import { selectWorktreesByRepo } from '@/store/workspace-record-selectors'

type ActiveView = AppState['activeView']

const RIGHT_SIDEBAR_SUPPRESSED_VIEWS = new Set<ActiveView>([
  'tasks',
  'activity',
  'automations',
  'space',
  'skills',
  'artifacts',
  'mobile'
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
  if (!activeRepo || isFolderRepo(activeRepo)) {
    return false
  }

  return true
}
