import { resolveWorktreeDisplayName } from '@/lib/workspace/display/worktree-default-display-name'
import { structuralValuesEqualIgnoringUndefined } from '../../../../../../shared/collections/structural-value-equality'
import { catalogRowsEqual } from '../../../../lib/catalog-reconciliation/catalog-row-reconciliation'
import type { DetectedWorktreeListResult, Worktree } from '../../../../../../shared/worktree/types'
import type { WorkspaceVisibleTabType } from '../../../../../../shared/workspace-layout/tab-groups/tab-types'

/** True when the rows match in place except for `sortOrder`, which an order save rewrites. */
export function worktreesDifferOnlyInSortOrder(
  current: readonly Worktree[] | undefined,
  next: readonly Worktree[]
): boolean {
  if (!current || current.length !== next.length) {
    return false
  }
  for (let index = 0; index < current.length; index++) {
    const row = current[index]
    const incoming = next[index]
    if (row === incoming) {
      continue
    }
    if (row.id !== incoming.id) {
      return false
    }
    const equalIgnoringSortOrder =
      row.sortOrder === incoming.sortOrder
        ? structuralValuesEqualIgnoringUndefined(row, incoming)
        : structuralValuesEqualIgnoringUndefined(
            { ...row, sortOrder: 0 },
            { ...incoming, sortOrder: 0 }
          )
    if (!equalIgnoringSortOrder) {
      return false
    }
  }
  return true
}

export function areDetectedWorktreeResultsEqual(
  current: DetectedWorktreeListResult | undefined,
  next: DetectedWorktreeListResult
): boolean {
  if (current === next) {
    return true
  }
  return Boolean(
    current &&
    current.repoId === next.repoId &&
    current.authoritative === next.authoritative &&
    current.source === next.source &&
    current.unavailableReason === next.unavailableReason &&
    current.failureKind === next.failureKind &&
    current.wslDistroStopped?.distro === next.wslDistroStopped?.distro &&
    current.wslDistroStopped?.state === next.wslDistroStopped?.state &&
    catalogRowsEqual(current.worktrees, next.worktrees)
  )
}

// Why: vscode/datastudio must round-trip on session restore, not collapse to 'editor'.
export function toVisibleTabType(contentType: string): WorkspaceVisibleTabType {
  if (
    contentType === 'browser' ||
    contentType === 'terminal' ||
    contentType === 'simulator' ||
    contentType === 'vscode' ||
    contentType === 'datastudio'
  ) {
    return contentType
  }
  return 'editor'
}
export function toVisibleWorktree(
  worktree: DetectedWorktreeListResult['worktrees'][number]
): Worktree {
  const {
    ownership: _ownership,
    selectedCheckout: _selectedCheckout,
    visible: _visible,
    ...base
  } = worktree
  if (!base.displayName) {
    base.displayName = resolveWorktreeDisplayName(base)
  }
  return base
}
