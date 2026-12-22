import {
  setGhAccountResolvers,
  setGitAccountCredentialResolver,
  setGitAccountIdentityResolver
} from '../git/command-runner/github-account-env'
import { setPinnedGithubLoginResolver } from '../git/repositories/git-username'
import {
  configureGithubAccountEnv,
  githubAccountBindingForCwd,
  githubAccountCommitIdentityForCwd,
  githubAccountGitCredentialForCwd,
  githubAccountLoginForCwd,
  githubAccountTokenForCwd,
  invalidateGithubAccountToken,
  requireGithubAccountToken
} from './github-account-env'

/** Makes gh, git network commands, commits and branch prefixes run as each project's own account. */
export function installProjectGithubAccounts(
  store: Parameters<typeof configureGithubAccountEnv>[0]
): void {
  configureGithubAccountEnv(store)
  setGhAccountResolvers({
    bindingForCwd: githubAccountBindingForCwd,
    tokenForCwd: githubAccountTokenForCwd,
    tokenForRef: requireGithubAccountToken,
    invalidate: invalidateGithubAccountToken
  })
  setGitAccountCredentialResolver(githubAccountGitCredentialForCwd, invalidateGithubAccountToken)
  setGitAccountIdentityResolver(githubAccountCommitIdentityForCwd)
  setPinnedGithubLoginResolver(githubAccountLoginForCwd)
}
