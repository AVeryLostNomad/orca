import { showNestedWorktreePreservedBranchesToast } from '@/components/sidebar/workspace-actions/deletion/nested-worktree-preserved-branches-toast'
import type { WorktreeOperationRoute } from '@/lib/workspace/ownership/worktree-operation-route'
import type { ExecutionHostId } from '../../../../../../shared/execution-host/execution-host'
import type { RuntimeClientTarget } from '../../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type { RemoveWorktreeResult } from '../../../../../../shared/worktree/create-types'
import type { WorktreeSliceGet } from '../listing/worktree-slice-types'
import { rememberPreservedBranchCleanup } from './preserved-branch-cleanup-target'

/** Deletes the branches nested removals kept when the user chose a forced delete; lists any that stay. */
export async function settleNestedPreservedBranches({
  get,
  branches,
  hostId,
  removalRoute,
  target,
  forceDelete
}: {
  get: WorktreeSliceGet
  branches: RemoveWorktreeResult['nestedPreservedBranches']
  hostId: ExecutionHostId | undefined
  removalRoute: WorktreeOperationRoute | null
  target: RuntimeClientTarget
  forceDelete: boolean
}): Promise<void> {
  const kept: NonNullable<typeof branches> = []
  for (const branch of branches ?? []) {
    // A detached checkout's commits live only on the branch Orca just made.
    if (!forceDelete || !branch.head || branch.reason === 'detached-commits') {
      kept.push(branch)
      continue
    }
    rememberPreservedBranchCleanup(branch.worktreeId, branch, hostId, removalRoute, target)
    const deleted = await get().forceDeletePreservedBranch(
      branch.worktreeId,
      branch.branchName,
      branch.head,
      {
        ...(hostId ? { hostId } : {}),
        ...(removalRoute?.runtimeEnvironmentId
          ? { runtimeEnvironmentId: removalRoute.runtimeEnvironmentId }
          : {}),
        suppressToast: true
      }
    )
    if (!deleted.ok) {
      kept.push(branch)
    }
  }
  showNestedWorktreePreservedBranchesToast(kept)
}
