import {
  pushTargetRemoteBranchExists,
  runPushWithDeletedRemoteBranchFallback
} from '../../../shared/git/remotes/deleted-remote-branch-push-fallback'
import type { GitCommandRunner } from '../../../shared/git/remotes/git-effective-upstream'
import type { GitPushTargetResolution } from '../../../shared/git/remotes/git-push-target-resolution'
import { resolveGitDefaultPushRemote } from '../../../shared/git/remotes/preferred-git-remote'

export async function pushResolvedTarget(
  runGit: GitCommandRunner,
  resolution: Exclude<GitPushTargetResolution, { kind: 'rejected' }>,
  forceWithLeaseRequested: boolean
): Promise<void> {
  const forceWithLeaseArg =
    resolution.kind === 'first-publish' && resolution.requireAbsentRemoteBranch
      ? `--force-with-lease=refs/heads/${resolution.requireAbsentRemoteBranch}:`
      : '--force-with-lease'
  const target =
    resolution.kind === 'target'
      ? resolution
      : {
          remote: resolution.remote ?? (await resolveGitDefaultPushRemote(runGit)),
          refspec: 'HEAD'
        }
  await runPushWithDeletedRemoteBranchFallback(
    async (forceWithLease) => {
      await runGit([
        'push',
        ...(forceWithLease ? [forceWithLeaseArg] : []),
        '--set-upstream',
        '--end-of-options',
        target.remote,
        target.refspec
      ])
    },
    {
      forceWithLease: forceWithLeaseRequested,
      remoteBranchExists: () => pushTargetRemoteBranchExists(runGit, target)
    }
  )
}
