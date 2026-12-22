import type { GhAccountBinding } from '../../../shared/github/accounts/account-binding'
import type { Repo } from '../../../shared/repository/repo-types'

type ClearableRepoUpdates = Partial<
  Pick<Repo, 'issueSourcePreference' | 'worktreeBasePath' | 'codeServerWorkspaceFile'>
> & { browserProfileId?: string | null; ghAccount?: GhAccountBinding | null }

/** Delete explicit-undefined clear fields before assigning the sanitized patch. */
export function deleteClearedRepoFields(repo: Repo, sanitizedUpdates: ClearableRepoUpdates): void {
  if (
    'issueSourcePreference' in sanitizedUpdates &&
    sanitizedUpdates.issueSourcePreference === undefined
  ) {
    delete repo.issueSourcePreference
    delete sanitizedUpdates.issueSourcePreference
  }
  if ('browserProfileId' in sanitizedUpdates && sanitizedUpdates.browserProfileId == null) {
    delete repo.browserProfileId
    delete sanitizedUpdates.browserProfileId
  }
  if ('ghAccount' in sanitizedUpdates && sanitizedUpdates.ghAccount == null) {
    delete repo.ghAccount
    delete sanitizedUpdates.ghAccount
  }
  if ('worktreeBasePath' in sanitizedUpdates && sanitizedUpdates.worktreeBasePath === undefined) {
    delete repo.worktreeBasePath
    delete sanitizedUpdates.worktreeBasePath
  }
  if (
    'codeServerWorkspaceFile' in sanitizedUpdates &&
    sanitizedUpdates.codeServerWorkspaceFile === undefined
  ) {
    delete repo.codeServerWorkspaceFile
    delete sanitizedUpdates.codeServerWorkspaceFile
  }
}
