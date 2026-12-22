import { installGitHubProjectAccounts } from '../../github/accounts/github-project-account'
import { installProjectGithubAccounts } from '../../github/project-github-account-install'
import type { RuntimeStore } from './runtime-store-contract'

/** Resolves each project's own GitHub account, and makes gh and git run as it. */
export function installRuntimeGitHubAccounts(
  store: RuntimeStore | null,
  worktrees: Parameters<typeof installGitHubProjectAccounts>[1]
): void {
  installGitHubProjectAccounts(store, worktrees)
  installProjectGithubAccounts(store)
}
