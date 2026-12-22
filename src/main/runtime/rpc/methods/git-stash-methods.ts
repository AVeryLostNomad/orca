import { defineMethod } from '../core'
import { defineGitUserActMethod } from './source-control/git/git-user-act-method'
import {
  GitStashPush,
  GitStashSha,
  WorktreeSelector
} from '../../../../shared/rpc-contract/source-control/git-params'

export const GIT_STASH_METHODS = [
  defineMethod({
    name: 'git.stashList',
    permission: 'workspace',
    share: 'not-shared',
    params: WorktreeSelector,
    handler: async (params, { runtime }) => runtime.listRuntimeGitStashes(params.worktree)
  }),
  defineMethod({
    name: 'git.stashFiles',
    permission: 'workspace',
    share: 'not-shared',
    params: GitStashSha,
    handler: async (params, { runtime }) =>
      runtime.listRuntimeGitStashFiles(params.worktree, params.sha)
  }),
  defineGitUserActMethod({
    name: 'git.stashPush',
    permission: 'workspace',
    share: 'not-shared',
    params: GitStashPush,
    handler: async (params, { runtime }) =>
      runtime.pushRuntimeGitStash(params.worktree, params.request)
  }),
  defineGitUserActMethod({
    name: 'git.stashApply',
    permission: 'workspace',
    share: 'not-shared',
    params: GitStashSha,
    handler: async (params, { runtime }) =>
      runtime.applyRuntimeGitStash(params.worktree, params.sha)
  }),
  defineGitUserActMethod({
    name: 'git.stashDrop',
    permission: 'workspace',
    share: 'not-shared',
    params: GitStashSha,
    handler: async (params, { runtime }) => runtime.dropRuntimeGitStash(params.worktree, params.sha)
  })
]
