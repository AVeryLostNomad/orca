import React, { Suspense } from 'react'
import { lazyWithRetry as lazy } from '@/app-shell/startup/lazy-with-retry'
import { useWorkspaceKanbanDrawerLingering } from './use-workspace-kanban-drawer-lingering'
import type { ExecutionHostId } from '../../../../../../shared/execution-host/execution-host'

const WorkspaceKanbanDrawerContent = lazy(() => import('./WorkspaceKanbanDrawerContent'))

export type WorkspaceKanbanDrawerProps = {
  leftSidebarStyle?: React.CSSProperties
  open: boolean
  statusBarVisible: boolean
  dragPreview: boolean
  preserveOpenForMenu: boolean
  onOpenChange: (open: boolean) => void
  onMenuOpenChange: (open: boolean) => void
  /** The sidebar's host page; the board shows the same host's workspaces. */
  hostPageId?: ExecutionHostId
}

export default function WorkspaceKanbanDrawer(
  props: WorkspaceKanbanDrawerProps
): React.JSX.Element | null {
  const lingering = useWorkspaceKanbanDrawerLingering(props.open)

  if (!props.open && !lingering) {
    return null
  }
  return (
    <Suspense fallback={null}>
      <WorkspaceKanbanDrawerContent {...props} />
    </Suspense>
  )
}
