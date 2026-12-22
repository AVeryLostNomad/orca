import { GitMoveChanges } from '../../../../../../shared/rpc-contract/source-control/git-params'
import { defineGitUserActMethod } from './git-user-act-method'

export const GIT_MOVE_CHANGES_METHODS = [
  defineGitUserActMethod({
    name: 'git.moveChanges',
    permission: 'workspace',
    share: 'not-shared',
    params: GitMoveChanges,
    handler: async (params, { runtime }) =>
      runtime.moveRuntimeGitChanges(params.worktree, params.targetWorktree)
  })
]
