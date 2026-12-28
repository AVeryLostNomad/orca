import type { ExecutionHostId } from '../../../../../../shared/execution-host/execution-host'
import type { ConfirmedUnsavedDiscards } from './removed-workspace-unsaved-files'

import type { NestedWorktreeRemovalApproval } from '../../../../../../shared/worktree/removal/nested-removal'

export type RemoveWorktreeOptions = {
  /** Renderer-only admission check after hook trust, immediately before destructive dispatch. */
  assertBeforeDispatch?: () => void
  approvedNestedWorktrees?: NestedWorktreeRemovalApproval[]
  // forget-local retires renderer state without remote Git/FS work when the pinned SSH host is gone/disconnected.
  mode?: 'remove' | 'forget-local'
  suppressPreservedBranchToast?: boolean
  // Every delete the user chose: whatever uses the workspace is ended and never blocks it.
  // Cleanup and other flows without that choice keep the proof that every PTY stopped (#11960).
  allowUnverifiedPtyStop?: boolean
  // A chosen forced delete or Delete Anyway: a failed archive hook warns instead of refusing (#19334).
  allowFailedArchiveHook?: boolean
  /** Delete the branch even when unmerged or checked out elsewhere, without offering to keep it. */
  forceDeleteBranch?: boolean
  snapshotPruneBatchId?: string
  /** Fresh cleanup-scan evidence for a same-id owner not represented in the catalog. */
  sameIdSurvivingHostId?: ExecutionHostId
  /** Both scan owners are in this cleanup batch, so neither is a survivor. */
  ignoreWorkspaceCleanupScanSurvivors?: boolean
  /** The text a dialog listed when the user confirmed discarding it; other edits are offered back. */
  confirmedDiscards?: ConfirmedUnsavedDiscards
  /** Only unregister a freshly verified absent prunable checkout; keep if a directory reappeared. */
  requireMissingCheckout?: boolean
}
