import { isAnyBranchReservedByWorktreeOperation } from '../../../../shared/git/worktrees/git-worktree-admin'
import { probeBranchUsageFromWorktreeAdmin } from '../../../../shared/git/worktrees/git-worktree-branch-usage'
import { parseWorktreeList } from '../../../../shared/git/worktrees/git-worktree-porcelain-parser'
import { listWorktreesStrict } from '../catalog/worktree-listing'
import { type GitWorktreeExecOptions, normalizeLocalBranchRef } from '../worktree-operation-options'
import { buildWorktreeAdminOptions } from './missing-worktree-registration-removal'

export type RunGit = (args: string[], cwd: string) => Promise<{ stdout: string; stderr: string }>

export async function isLocalBranchCheckedOut(
  repoPath: string,
  branchName: string,
  runGit: RunGit,
  options: GitWorktreeExecOptions
): Promise<boolean> {
  const { adminOptions } = buildWorktreeAdminOptions(repoPath, options)
  const adminUsage = await probeBranchUsageFromWorktreeAdmin(repoPath, branchName, adminOptions)
  if (adminUsage.status === 'free') {
    return false
  }
  if (adminUsage.status === 'in-use') {
    return true
  }
  const { stdout } = await runGit(['worktree', 'list', '--porcelain'], repoPath)
  const worktrees = parseWorktreeList(stdout)
  const foldBranch = adminUsage.caseInsensitive
    ? (name: string) => name.toLowerCase()
    : (name: string) => name
  const watchedBranches = new Set(adminUsage.watchedBranches.map(foldBranch))
  return (
    worktrees.some((worktree) =>
      watchedBranches.has(foldBranch(normalizeLocalBranchRef(worktree.branch)))
    ) ||
    isAnyBranchReservedByWorktreeOperation(
      repoPath,
      adminUsage.watchedBranches,
      worktrees,
      adminOptions,
      adminUsage.caseInsensitive
    )
  )
}

/** Detaches every checkout of the branch at its current commit; their files and index stay untouched. */
export async function detachCheckoutsOfBranch(
  repoPath: string,
  branchName: string,
  runGit: RunGit,
  options: GitWorktreeExecOptions
): Promise<void> {
  for (const worktree of await listWorktreesStrict(repoPath, options)) {
    if (worktree.prunable || normalizeLocalBranchRef(worktree.branch) !== branchName) {
      continue
    }
    console.warn(`[git] detaching ${worktree.path} from "${branchName}" to delete that branch`)
    const reason = `orca: branch ${branchName} deleted`
    await runGit(['update-ref', '--no-deref', '-m', reason, 'HEAD', worktree.head], worktree.path)
  }
}
