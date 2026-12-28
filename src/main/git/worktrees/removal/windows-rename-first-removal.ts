import { differentCheckoutAtPathError } from '../../../../shared/worktree/removal/removal'
import { readCheckoutMarkerState } from '../../../workspaces/removal/worktree-removal-gitdir-identity'
import {
  isCheckoutInUseError,
  renameWorktreeToTrash,
  restoreWorktreeFromTrash,
  scheduleTrashDelete
} from '../../worktree-trash-removal'
import { listWorktreesStrict } from '../catalog/worktree-listing'
import { areWorktreePathsEqual } from '../catalog/worktree-path-comparison'
import type { RemoveWorktreeOptions } from '../worktree-operation-options'
import { removeMissingWorktreeRegistration } from './missing-worktree-registration-removal'
import { authorizeWindowsCheckout } from './windows-worktree-removal'

/**
 * Moves a registered checkout aside, unregisters it, and deletes the files in a child process. A folder
 * another program holds refuses the move, so nothing is deleted. `endHolders` ends that program first.
 * False leaves it to in-place deletion.
 */
export async function removeWindowsCheckoutByRename(
  repoPath: string,
  worktreePath: string,
  force: boolean,
  options: RemoveWorktreeOptions,
  endHolders = false
): Promise<boolean> {
  if (options.forbidAnyMarker) {
    return false
  }
  const marker = await readCheckoutMarkerState(worktreePath, options)
  if (marker.kind !== 'file') {
    return false
  }
  const registered = (await listWorktreesStrict(repoPath, options)).some((row) =>
    areWorktreePathsEqual(row.path, worktreePath)
  )
  const expectedMarker = options.expectedMarker ?? marker.identity
  if (
    !registered ||
    !(await authorizeWindowsCheckout(repoPath, worktreePath, force, { ...options, expectedMarker }))
  ) {
    return false
  }
  let trashPath: string
  try {
    trashPath = await renameWorktreeToTrash(worktreePath, endHolders)
  } catch (error) {
    if (endHolders && isCheckoutInUseError(error)) {
      return false
    }
    throw error
  }
  try {
    const moved = await readCheckoutMarkerState(trashPath, options)
    if (moved.kind !== 'file' || moved.identity !== expectedMarker) {
      throw differentCheckoutAtPathError(worktreePath)
    }
    await removeMissingWorktreeRegistration(repoPath, worktreePath, { ...options, force })
  } catch (error) {
    // Put the checkout back so a failed unregistration changes nothing on disk.
    await restoreWorktreeFromTrash(trashPath, worktreePath)
    throw error
  }
  scheduleTrashDelete(trashPath, endHolders)
  return true
}
