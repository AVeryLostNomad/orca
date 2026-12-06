import type { AppState } from '@/store/types'
import type { TabSplitDirection, TabSplitTarget } from '@/store/slices/tabs/tabs-slice-contract'
import { liveLayoutGroupIds } from '@/store/slices/editor/tabs/editor-open-target-group'
import type { TabGroup } from '../../../shared/tab-types'

export type CliBrowserTabSplitPlacement = { targetGroupId: string } | { split: TabSplitTarget }

export type CliBrowserTabSplitState = Partial<
  Pick<AppState, 'layoutByWorktree' | 'activeGroupIdByWorktree'>
> & {
  groupsByWorktree?: Record<string, readonly Pick<TabGroup, 'id' | 'activeTabId'>[]>
}

/** `orca tab create --split`: a new pane beside the worktree's active pane. */
export function resolveCliBrowserTabSplitPlacement(
  state: CliBrowserTabSplitState,
  worktreeId: string,
  splitDirection: TabSplitDirection,
  activate: boolean
): CliBrowserTabSplitPlacement | null {
  const visibleGroupIds = liveLayoutGroupIds(state, worktreeId)
  const activeGroupId = state.activeGroupIdByWorktree?.[worktreeId]
  const sourceGroupId =
    activeGroupId && visibleGroupIds.has(activeGroupId) ? activeGroupId : [...visibleGroupIds][0]
  if (!sourceGroupId) {
    return null
  }
  const sourceGroup = (state.groupsByWorktree?.[worktreeId] ?? []).find(
    (group) => group.id === sourceGroupId
  )
  // Why: an empty pane covers nothing, so the tab fills it instead of splitting beside it.
  if (!sourceGroup?.activeTabId) {
    return { targetGroupId: sourceGroupId }
  }
  return { split: { sourceGroupId, splitDirection, activate } }
}
