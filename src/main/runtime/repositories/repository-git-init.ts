import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import {
  repoCreateFailure,
  type RepoCreateFailure
} from '../../../shared/repository/creation/repo-create-failure-copy'
import type { GitAuthorIdentity } from '../../../shared/git-author-identity'
import { gitExecFileAsync } from '../../git/command-runner/git-exec-file'

export async function initializeCreatedGitRepo(
  targetPath: string,
  createdDir: boolean,
  authorIdentity?: GitAuthorIdentity | null
): Promise<RepoCreateFailure | null> {
  let step: 'init' | 'commit' = 'init'
  try {
    // Host Git on purpose: the new repo has no project yet, even inside one.
    const hostGitInTarget = { cwd: targetPath, hostGit: true } as const
    await gitExecFileAsync(['init'], hostGitInTarget)
    step = 'commit'
    if (authorIdentity) {
      await gitExecFileAsync(['config', 'user.name', authorIdentity.name], hostGitInTarget)
      await gitExecFileAsync(['config', 'user.email', authorIdentity.email], hostGitInTarget)
    }
    await gitExecFileAsync(['commit', '--allow-empty', '-m', 'Initial commit'], {
      ...hostGitInTarget,
      // Ambient GIT_AUTHOR_* would override the repo config written above.
      ...(authorIdentity
        ? {
            env: {
              ...process.env,
              GIT_AUTHOR_NAME: authorIdentity.name,
              GIT_AUTHOR_EMAIL: authorIdentity.email,
              GIT_COMMITTER_NAME: authorIdentity.name,
              GIT_COMMITTER_EMAIL: authorIdentity.email
            }
          }
        : {})
    })
    return null
  } catch (error) {
    if (createdDir) {
      await rm(targetPath, { recursive: true, force: true }).catch(() => {})
    } else if (step === 'commit') {
      await rm(join(targetPath, '.git'), {
        recursive: true,
        force: true
      }).catch(() => {})
    }
    const message = error instanceof Error ? error.message : String(error)
    if (step === 'commit' && /Please tell me who you are|user\.name|user\.email/i.test(message)) {
      return repoCreateFailure('gitIdentityMissing')
    }
    return repoCreateFailure(step === 'init' ? 'gitInitFailed' : 'initialCommitFailed', {
      detail: message
    })
  }
}
