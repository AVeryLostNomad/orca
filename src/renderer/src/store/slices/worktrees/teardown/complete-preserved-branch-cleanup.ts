import type { RemoveWorktreeResult } from '../../../../../../shared/worktree/create-types'
import type { Worktree } from '../../../../../../shared/worktree/types'
import type { WorktreeSlice } from '../worktree-slice-contract'
import type { WorktreeSliceGet } from '../listing/worktree-slice-types'
import { showPreservedBranchToast } from '@/components/sidebar/workspace-actions/deletion/preserved-branch-toast'

export async function completePreservedBranchCleanup({
  get,
  worktreeId,
  removalResult,
  worktreeBeforeRemoval,
  branchCleanupOptions,
  forceDeleteBranch = false,
  suppressToast
}: {
  get: WorktreeSliceGet
  worktreeId: string
  removalResult: RemoveWorktreeResult | undefined
  worktreeBeforeRemoval: Pick<Worktree, 'displayName' | 'isMainWorktree'> | undefined
  branchCleanupOptions: NonNullable<Parameters<WorktreeSlice['forceDeletePreservedBranch']>[3]>
  /** The user chose a forced delete, so the branch goes with the workspace. */
  forceDeleteBranch?: boolean
  suppressToast: boolean
}): Promise<boolean> {
  const preservedBranch = removalResult?.preservedBranch
  if (!preservedBranch) {
    return false
  }
  // A detached checkout's commits live only on the branch Orca just made, so neither the
  // always-delete preference nor a forced delete applies to it.
  const honorsAlwaysDelete = preservedBranch.reason !== 'detached-commits'
  const autoDeleted =
    preservedBranch.head &&
    honorsAlwaysDelete &&
    (forceDeleteBranch || get().settings?.alwaysForceDeletePreservedBranches === true)
      ? (
          await get().forceDeletePreservedBranch(
            worktreeId,
            preservedBranch.branchName,
            preservedBranch.head,
            { ...branchCleanupOptions, suppressToast: true }
          )
        ).ok
      : false
  if (!autoDeleted && !suppressToast) {
    showPreservedBranchToast(
      removalResult,
      worktreeBeforeRemoval,
      (branch, expectedHead) => {
        void get().forceDeletePreservedBranch(
          worktreeId,
          branch,
          expectedHead,
          branchCleanupOptions
        )
      },
      honorsAlwaysDelete
        ? () => get().updateSettingsOrThrow({ alwaysForceDeletePreservedBranches: true })
        : undefined
    )
  }
  return autoDeleted
}
