// The window draws its own embedded tabs at once; main then holds them, so frames and saves keep them.

import { recordLayoutApply } from '@/runtime/workspace-layout/commands/layout-apply-send'
import {
  isDesktopSurfaceTabKind,
  type Tab
} from '../../../../../shared/workspace-layout/tab-groups/tab-types'
import type { AppState } from '../../types'

export function recordDesktopSurfaceTabInLayoutOwner(state: AppState, tab: Tab): void {
  if (!isDesktopSurfaceTabKind(tab.contentType)) {
    return
  }
  const index = state.groupsByWorktree[tab.worktreeId]
    ?.find((group) => group.id === tab.groupId)
    ?.tabOrder.indexOf(tab.id)
  recordLayoutApply(state, tab.worktreeId, {
    type: 'openDesktopSurfaceTab',
    tabId: tab.id,
    contentType: tab.contentType,
    entityId: tab.entityId,
    groupId: tab.groupId,
    createdAt: tab.createdAt,
    ...(tab.isPinned ? { isPinned: true } : {}),
    ...(index !== undefined && index >= 0 ? { index } : {})
  })
}
