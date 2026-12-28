import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import { endWindowsPathHolders } from '../../../windows/windows-path-holders'
import { isWorktreePathMissing } from '../../../workspaces/removal/worktree-removal-safety'
import { isCheckoutInUseError } from '../../worktree-trash-removal'
import { listWorktreesStrict } from '../catalog/worktree-listing'
import { areWorktreePathsEqual } from '../catalog/worktree-path-comparison'
import type { RemoveWorktreeOptions } from '../worktree-operation-options'
import { includeCommitsSinceListing } from './detached-worktree-head-preservation'
import {
  removeHeldWorktreeRegistration,
  removeMissingWorktreeRegistration
} from './missing-worktree-registration-removal'
import { removeWindowsCheckoutByRename } from './windows-rename-first-removal'
import { removeWindowsCheckout } from './windows-worktree-removal'

export async function assertWindowsCheckoutMissing(worktreePath: string): Promise<void> {
  if (!(await isWorktreePathMissing(worktreePath))) {
    throw new Error(`Worktree path appeared during deletion: ${worktreePath}. Retry deletion.`)
  }
}

/**
 * Deletes a checkout with native Windows deletion, then unregisters it when Git still lists it.
 * With `endHolders`, programs using it are ended, and the worktree is unregistered even if one that
 * cannot be ended (an elevated one) keeps its folder; returns true when that folder is left behind.
 */
export async function removeRegisteredWindowsCheckout(
  repoPath: string,
  worktreePath: string,
  force: boolean,
  {
    removedWorktree,
    detachedHead,
    endHolders,
    options
  }: {
    removedWorktree: NonNullable<RemoveWorktreeOptions['knownRemovedWorktree']> | null
    detachedHead: string
    endHolders: boolean
    options: RemoveWorktreeOptions
  }
): Promise<boolean> {
  const windowsOptions = {
    ...options,
    knownRemovedWorktree: await includeCommitsSinceListing(
      repoPath,
      removedWorktree,
      detachedHead,
      options
    )
  }
  if (
    !(await removeWindowsCheckoutByRename(
      repoPath,
      worktreePath,
      force,
      windowsOptions,
      endHolders
    ))
  ) {
    const deleteInPlace = () =>
      removeWindowsCheckout(repoPath, worktreePath, force, windowsOptions).then(
        () => true,
        (error: unknown) => {
          if (endHolders && isCheckoutInUseError(error)) {
            return false
          }
          throw error
        }
      )
    if (!(await deleteInPlace())) {
      await endWindowsPathHolders(worktreePath)
      if (!(await deleteInPlace())) {
        console.warn(`[worktrees] unregistering ${worktreePath} although its folder is still held`)
        await removeHeldWorktreeRegistration(repoPath, worktreePath, options)
        await rm(join(worktreePath, '.git'), { force: true }).catch(() => undefined)
        return true
      }
    }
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
  return false
}
