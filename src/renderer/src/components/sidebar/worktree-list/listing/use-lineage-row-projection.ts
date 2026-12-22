import { useMemo } from 'react'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import type { ExecutionHostId } from '../../../../../../shared/execution-host/execution-host'
import type { WorktreeGroupBy } from '../../../../../../shared/sidebar-list/row-types'
import type { RenderRow } from './render-row'
import {
  buildLineageRowProjection,
  getActiveFamilyRoots,
  type LineageRowProjection
} from './lineage-row-projection'

const EMPTY_SUBTREE_RANGES: readonly { start: number; end: number }[] = []

export function useDraggedSubtreeRanges(
  projection: LineageRowProjection,
  identity: string | null
): readonly { start: number; end: number }[] {
  return useMemo(() => {
    const occurrences = identity ? projection.occurrencesByIdentity.get(identity) : undefined
    return occurrences?.length
      ? occurrences.map((start) => ({ start, end: projection.frames[start].end }))
      : EMPTY_SUBTREE_RANGES
  }, [projection, identity])
}

export function useLineageRowProjection({
  rows,
  groupBy,
  newCardStyle,
  newCardStyleV2 = false,
  activeWorktreeId,
  activeWorkspaceExecutionHostId
}: {
  rows: RenderRow[]
  groupBy: WorktreeGroupBy
  newCardStyle: boolean
  newCardStyleV2?: boolean
  activeWorktreeId: string | null
  activeWorkspaceExecutionHostId: ExecutionHostId | null
}) {
  const statusLane = useAppStoreKey('worktreeCardProperties', (worktreeCardProperties) =>
    newCardStyle && !newCardStyleV2 ? worktreeCardProperties.includes('status') : false
  )
  const projection = useMemo(
    () =>
      buildLineageRowProjection(rows, groupBy, newCardStyle, statusLane, { v2: newCardStyleV2 }),
    [rows, groupBy, newCardStyle, statusLane, newCardStyleV2]
  )
  const firstHeaderIndex = useMemo(
    () => rows.findIndex((row) => row.type === 'header' || row.type === 'host-header'),
    [rows]
  )
  const activeFamilyRoots = useMemo(
    () => getActiveFamilyRoots(rows, projection, activeWorktreeId, activeWorkspaceExecutionHostId),
    [activeWorktreeId, activeWorkspaceExecutionHostId, projection, rows]
  )
  return { projection, activeFamilyRoots, firstHeaderIndex }
}
