import { ipcRenderer } from 'electron'
import type { GitStashPushRequest } from '../../../shared/git-stash'
import type {
  WorktreeMergeIntoTargetArgs,
  WorktreeMergeIntoTargetResult
} from '../../../shared/worktree-merge-types'

/** Moves a worktree's changes elsewhere: into another worktree, a target branch, or a stash. */
export const gitChangeRelocationApi = {
  mergeWorktreeIntoTarget: (
    args: WorktreeMergeIntoTargetArgs
  ): Promise<WorktreeMergeIntoTargetResult> =>
    ipcRenderer.invoke('git:mergeWorktreeIntoTarget', args),
  moveChanges: (args: {
    worktreePath: string
    targetWorktreePath: string
    connectionId?: string
  }) => ipcRenderer.invoke('git:moveChanges', args),
  stashList: (args: { worktreePath: string; connectionId?: string }) =>
    ipcRenderer.invoke('git:stashList', args),
  stashFiles: (args: { worktreePath: string; sha: string; connectionId?: string }) =>
    ipcRenderer.invoke('git:stashFiles', args),
  stashPush: (args: {
    worktreePath: string
    request: GitStashPushRequest
    connectionId?: string
  }) => ipcRenderer.invoke('git:stashPush', args),
  stashApply: (args: { worktreePath: string; sha: string; connectionId?: string }) =>
    ipcRenderer.invoke('git:stashApply', args),
  stashDrop: (args: { worktreePath: string; sha: string; connectionId?: string }) =>
    ipcRenderer.invoke('git:stashDrop', args)
}
