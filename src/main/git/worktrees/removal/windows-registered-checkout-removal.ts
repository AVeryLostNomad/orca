import { isWorktreePathMissing } from '../../../workspaces/removal/worktree-removal-safety'
import { listWorktreesStrict } from '../catalog/worktree-listing'
import { areWorktreePathsEqual } from '../catalog/worktree-path-comparison'
import type { RemoveWorktreeOptions } from '../worktree-operation-options'
import { includeCommitsSinceListing } from './detached-worktree-head-preservation'
import { removeMissingWorktreeRegistration } from './missing-worktree-registration-removal'
import { removeWindowsCheckoutByRename } from './windows-rename-first-removal'
import { removeWindowsCheckout } from './windows-worktree-removal'

export async function assertWindowsCheckoutMissing(worktreePath: string): Promise<void> {
  if (!(await isWorktreePathMissing(worktreePath))) {
    throw new Error(`Worktree path appeared during deletion: ${worktreePath}. Retry deletion.`)
  }
}

/** Deletes a checkout with native Windows deletion, then unregisters it when Git still lists it. */
export async function removeRegisteredWindowsCheckout(
  repoPath: string,
  worktreePath: string,
  force: boolean,
  {
    removedWorktree,
    detachedHead,
    options
  }: {
    removedWorktree: NonNullable<RemoveWorktreeOptions['knownRemovedWorktree']> | null
    detachedHead: string
    options: RemoveWorktreeOptions
  }
): Promise<void> {
  const windowsOptions = {
    ...options,
    knownRemovedWorktree: await includeCommitsSinceListing(
      repoPath,
      removedWorktree,
      detachedHead,
      options
    )
  }
  if (!(await removeWindowsCheckoutByRename(repoPath, worktreePath, force, windowsOptions))) {
    await removeWindowsCheckout(repoPath, worktreePath, force, windowsOptions)
  }
  // Release only this administrative entry, and never override a newly acquired Git lock.
  if (
    (await listWorktreesStrict(repoPath, options)).some((row) =>
      areWorktreePathsEqual(row.path, worktreePath)
    )
  ) {
    await assertWindowsCheckoutMissing(worktreePath)
    await removeMissingWorktreeRegistration(repoPath, worktreePath, { ...options, force })
  }
}
