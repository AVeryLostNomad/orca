import type { GitMoveChangesResult } from '../../../../../shared/git-move-changes'
import { splitWorktreeIdForFilesystem } from '../../../../../shared/worktree/id'
import { callRuntimeRpc } from '../../rpc/calls/runtime-rpc-call'
import { toRuntimeWorktreeSelector } from '../../rpc/targets/runtime-worktree-selector'
import { resolveLocalWorktreePath, type RuntimeGitContext } from './runtime-git-client-context'

export async function moveRuntimeGitChangesToWorktree(
  context: RuntimeGitContext,
  target: { worktreeId: string; worktreePath: string }
): Promise<GitMoveChangesResult> {
  const runtimeTarget = context.target
  if (runtimeTarget.kind === 'local' || !context.worktreeId) {
    return window.api.git.moveChanges({
      worktreePath: resolveLocalWorktreePath(context),
      targetWorktreePath:
        splitWorktreeIdForFilesystem(target.worktreeId)?.worktreePath ?? target.worktreePath,
      connectionId: context.connectionId
    })
  }
  return callRuntimeRpc<GitMoveChangesResult>(
    runtimeTarget,
    'git.moveChanges',
    {
      worktree: toRuntimeWorktreeSelector(context.worktreeId),
      targetWorktree: toRuntimeWorktreeSelector(target.worktreeId)
    },
    { timeoutMs: 30_000 }
  )
}
