import { checksPanelDivergedTwins } from '../../checks-panel/presentation/checks-panel-empty-state'
import { hasUpstreamPatchIdCollision } from '../../../../../../shared/git/remotes/git-upstream-status'
import type {
  GitConflictOperation,
  GitUpstreamStatus
} from '../../../../../../shared/git/status/git-status-types'
import type { GitPushTarget } from '../../../../../../shared/worktree/types'
import type { DivergedTwinsNextStep } from '../../../../../../shared/source-control/decisions/source-control-primary-action-decision-types'
import type { OrcaRebaseMarker } from './worktree-operation-store'

/** Whitespace twins: Pull merges both; a paused merge or rebase owns the panel instead. */
export function resolveDivergedTwinsNextStep(args: {
  conflictOperation: GitConflictOperation
  remoteStatus: GitUpstreamStatus | undefined
  orcaRebase: OrcaRebaseMarker | null
  branchName: string
  pushTarget: GitPushTarget | undefined
  statusHead: string | null | undefined
  orcaRebaseApplies: boolean
}): { nextStep: DivergedTwinsNextStep | undefined; suppressPullAfterRebase: boolean } {
  const step = resolveTwinsStep(args)
  return {
    // Twins without a proven Orca rewrite (e.g. the tip moved since) fall back to Pull.
    suppressPullAfterRebase: args.orcaRebaseApplies && step !== 'pull',
    // pull.ff=only makes Pull refuse the twin merge, so there is no Pull step to offer.
    nextStep: step === 'pull' && args.remoteStatus?.pullFastForwardOnly ? undefined : step
  }
}

function resolveTwinsStep(
  args: Omit<Parameters<typeof resolveDivergedTwinsNextStep>[0], 'orcaRebaseApplies'>
): DivergedTwinsNextStep | undefined {
  if (args.conflictOperation !== 'unknown' || !hasUpstreamPatchIdCollision(args.remoteStatus)) {
    return undefined
  }
  // Same rule as Checks: Force Push alone only after Orca's own rebase, when it lands on the upstream.
  const forcePushResolves =
    checksPanelDivergedTwins(args.remoteStatus, args.orcaRebase, args.branchName, args.pushTarget)
      ?.action === 'force_push' &&
    // Status can observe a reset before the upstream probe catches up.
    (!args.statusHead || args.statusHead === args.orcaRebase?.headOid)
  return forcePushResolves ? 'force_push' : 'pull'
}
