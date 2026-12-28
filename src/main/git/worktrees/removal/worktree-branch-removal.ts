import type { RemoveWorktreeResult } from '../../../../shared/worktree/create-types'
import { withRepoRefMaintenancePaused } from '../../refs/maintenance/local-repo-ref-maintenance'
import { gitExecFileAsync } from '../../command-runner/git-exec-file'
import { localBranchHasNoUnmergedChanges } from '../../refs/resolution/local-branch-merge-proof'
import { isBranchCheckedOutInWorktreeError } from '../../../../shared/git/branches/git-branch-delete-refusal'
import { isShowRefNoMatchError } from '../../../../shared/git/refs/git-show-ref-no-match'
import { withDeadGitLocksReleased } from './dead-git-lock-release'
import {
  detachCheckoutsOfBranch,
  isLocalBranchCheckedOut,
  type RunGit
} from './local-branch-checkout-usage'
import {
  branchMovedMessage,
  checkedOutMessage,
  INVALID_BRANCH_NAME_MESSAGE,
  missingSavedCommitMessage
} from '../../../../shared/git/branches/preserved-branch-force-delete-refusal'

import {
  type GitWorktreeExecOptions,
  type RemoveWorktreeOptions,
  gitExecOptions
} from '../worktree-operation-options'
import {
  isProtectedDefaultBranch,
  verifiedMergedBranchMatches
} from './verified-merged-branch-guard'

class BranchCheckedOutError extends Error {
  constructor(branchName: string) {
    super(checkedOutMessage(branchName))
    this.name = 'BranchCheckedOutError'
  }
}

export async function localBranchExists(
  repoPath: string,
  branchName: string,
  options: RemoveWorktreeOptions = {}
): Promise<boolean> {
  try {
    await gitExecFileAsync(
      ['show-ref', '--verify', '--quiet', '--', `refs/heads/${branchName}`],
      gitExecOptions(repoPath, options)
    )
    return true
  } catch (error) {
    // Only show-ref exit 1 proves absence; other errors must fail removal, not skip branch cleanup.
    if (!isShowRefNoMatchError(error)) {
      throw error
    }
    return false
  }
}

export async function deleteBranchAfterWorktreeRemoval(
  repoPath: string,
  branchName: string,
  branchHead: string,
  options: RemoveWorktreeOptions
): Promise<RemoveWorktreeResult> {
  if (options.forceBranchDelete === true) {
    // Force delete is reserved for failed-creation rollback.
    try {
      const outcome = await forceDeleteBranchViaGit(repoPath, branchName, options)
      if (outcome === 'checked-out') {
        return { branchDeleted: false, branchDeleteOutcome: 'checked-out' }
      }
      return { branchDeleted: true, branchDeleteOutcome: 'deleted' }
    } catch (error) {
      if (!(await localBranchExists(repoPath, branchName, options).catch(() => true))) {
        return { branchDeleted: false, branchDeleteOutcome: 'not-found' }
      }
      const preservedHead =
        (await readLiveLocalBranchHead(repoPath, branchName, options)) ?? branchHead
      console.warn(
        `[git] Preserved local branch "${branchName}" after removing worktree (force delete failed)`,
        error
      )
      return {
        branchDeleted: false,
        branchDeleteOutcome: 'preserved',
        preservedBranch: { branchName, ...(preservedHead ? { head: preservedHead } : {}) }
      }
    }
  }

  const runGit = (args: string[], cwd: string) =>
    gitExecFileAsync(args, gitExecOptions(cwd, options))
  try {
    if (await isLocalBranchCheckedOut(repoPath, branchName, runGit, options)) {
      return await keepCheckedOutBranch(repoPath, branchName, runGit, options)
    }
    // Read live tip before proving merge so compare-and-delete rejects concurrent commits.
    const liveHead = await readLiveLocalBranchHead(repoPath, branchName, options)
    if (!liveHead) {
      if (!(await localBranchExists(repoPath, branchName, options).catch(() => true))) {
        return { branchDeleted: false, branchDeleteOutcome: 'not-found' }
      }
      throw new Error(`Could not resolve local branch "${branchName}".`)
    }
    // Verified merged review proves this exact commit landed (squash/rebase included); compare-and-delete re-verifies atomically.
    if (verifiedMergedBranchMatches(branchName, liveHead, options.verifiedMergedBranch)) {
      if (await isProtectedDefaultBranch(repoPath, branchName, runGit)) {
        return await preserveLocalBranch(
          repoPath,
          branchName,
          liveHead,
          branchHead,
          options,
          'protected default branch'
        )
      }
      await forceDeleteLocalBranch(repoPath, branchName, liveHead, runGit, options)
      return { branchDeleted: true, branchDeleteOutcome: 'deleted' }
    }
    // Prove merge against base/target refs before deleting: `git branch -d` accepts `@{upstream}` containment.
    const hasNoUnmergedChanges = await localBranchHasNoUnmergedChanges({
      cwd: repoPath,
      branchName,
      branchOid: liveHead,
      refreshRemoteTargets: true,
      options
    })
    if (hasNoUnmergedChanges) {
      await forceDeleteLocalBranch(repoPath, branchName, liveHead, runGit, options)
      return { branchDeleted: true, branchDeleteOutcome: 'deleted' }
    }
    return await preserveLocalBranch(
      repoPath,
      branchName,
      liveHead,
      branchHead,
      options,
      'not fully merged'
    )
  } catch (error) {
    if (error instanceof BranchCheckedOutError || isBranchCheckedOutInWorktreeError(error)) {
      return keepCheckedOutBranch(repoPath, branchName, runGit, options)
    }
    const preservedHead =
      (await readLiveLocalBranchHead(repoPath, branchName, options)) ?? branchHead
    console.warn(
      `[git] Preserved local branch "${branchName}" after removing worktree (not fully merged)`,
      error
    )
    return {
      branchDeleted: false,
      branchDeleteOutcome: 'preserved',
      preservedBranch: { branchName, ...(preservedHead ? { head: preservedHead } : {}) }
    }
  }
}

/** Reports the branch as preserved too, so an explicit force delete can still release and delete it. */
async function keepCheckedOutBranch(
  repoPath: string,
  branchName: string,
  runGit: RunGit,
  options: RemoveWorktreeOptions
): Promise<RemoveWorktreeResult> {
  const head = (await isProtectedDefaultBranch(repoPath, branchName, runGit))
    ? undefined
    : await readLiveLocalBranchHead(repoPath, branchName, options)
  return {
    branchDeleted: false,
    branchDeleteOutcome: 'checked-out',
    ...(head ? { preservedBranch: { branchName, head } } : {})
  }
}

async function preserveLocalBranch(
  repoPath: string,
  branchName: string,
  liveHead: string,
  branchHead: string,
  options: RemoveWorktreeOptions,
  reason: string
): Promise<RemoveWorktreeResult> {
  // Re-read the live branch tip so preserved-branch compare-and-delete guards never lag behind concurrent commits.
  const preservedHead =
    (await readLiveLocalBranchHead(repoPath, branchName, options)) ?? liveHead ?? branchHead
  console.warn(`[git] Preserved local branch "${branchName}" after removing worktree (${reason})`)
  return {
    branchDeleted: false,
    branchDeleteOutcome: 'preserved',
    preservedBranch: { branchName, ...(preservedHead ? { head: preservedHead } : {}) }
  }
}

async function readLiveLocalBranchHead(
  repoPath: string,
  branchName: string,
  options: GitWorktreeExecOptions = {}
): Promise<string | undefined> {
  try {
    // `refs/heads/` prevents branch names from looking like flags; `--` would start a pathspec in rev-parse.
    const { stdout } = await gitExecFileAsync(
      ['rev-parse', '--verify', '--quiet', `refs/heads/${branchName}^{commit}`],
      gitExecOptions(repoPath, options)
    )
    const head = stdout.trim()
    return head.length > 0 ? head : undefined
  } catch {
    return undefined
  }
}

async function forceDeleteBranchViaGit(
  repoPath: string,
  branchName: string,
  options: GitWorktreeExecOptions = {}
): Promise<'deleted' | 'checked-out'> {
  try {
    await gitExecFileAsync(['branch', '-D', '--', branchName], gitExecOptions(repoPath, options))
    return 'deleted'
  } catch (error) {
    if (isBranchCheckedOutInWorktreeError(error)) {
      return 'checked-out'
    }
    throw error
  }
}

/**
 * Compare-and-deletes a local branch, refusing one in use by another worktree. `releaseUses` is the
 * user's explicit delete: it detaches those worktrees and clears ref locks a killed Git left.
 */
export async function forceDeleteLocalBranch(
  repoPath: string,
  branchName: string,
  expectedHead: string,
  runGit: RunGit = (args, cwd) => gitExecFileAsync(args, gitExecOptions(cwd, options)),
  options: GitWorktreeExecOptions & { releaseUses?: boolean } = {}
): Promise<void> {
  if (!branchName || branchName.includes('\0')) {
    throw new Error(INVALID_BRANCH_NAME_MESSAGE)
  }
  if (!expectedHead) {
    throw new Error(missingSavedCommitMessage(branchName))
  }
  const releaseUses =
    options.releaseUses === true && !(await isProtectedDefaultBranch(repoPath, branchName, runGit))
  if (await isLocalBranchCheckedOut(repoPath, branchName, runGit, options)) {
    if (!releaseUses) {
      throw new BranchCheckedOutError(branchName)
    }
    await detachCheckoutsOfBranch(repoPath, branchName, runGit, options)
  }
  const deleteRef = () =>
    runGit(['update-ref', '--no-deref', '-d', `refs/heads/${branchName}`, expectedHead], repoPath)
  // Compare-and-delete prevents stale actions from deleting a branch that moved.
  try {
    // Wait out packed-refs rewrites instead of killing the pack; --no-deref never deletes a symref target.
    await withRepoRefMaintenancePaused('branch-delete', () =>
      releaseUses ? withDeadGitLocksReleased(deleteRef, repoPath, options) : deleteRef()
    )
  } catch {
    throw new Error(branchMovedMessage(branchName))
  }
  try {
    // A paused rebase or bisect elsewhere still names the branch, but works from its own commit.
    if (!releaseUses && (await isLocalBranchCheckedOut(repoPath, branchName, runGit, options))) {
      throw new BranchCheckedOutError(branchName)
    }
  } catch (error) {
    try {
      const restoreArgs = ['update-ref', '--no-deref', `refs/heads/${branchName}`, expectedHead, '']
      // Omit caller abort signal so a mid-flight cancellation cannot strand the deleted ref.
      await (options.signal
        ? gitExecFileAsync(
            restoreArgs,
            gitExecOptions(repoPath, options.wslDistro ? { wslDistro: options.wslDistro } : {})
          )
        : runGit(restoreArgs, repoPath))
    } catch (restoreError) {
      console.warn(
        `[git] Failed to restore local branch "${branchName}" after concurrent checkout`,
        restoreError
      )
    }
    throw error
  }
  try {
    await runGit(['config', '--remove-section', `branch.${branchName}`], repoPath)
  } catch {}
}
