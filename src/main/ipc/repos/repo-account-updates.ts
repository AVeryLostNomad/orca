import {
  normalizeGhAccountBinding,
  type GhAccountBinding
} from '../../../shared/github/accounts/account-binding'
import { isValidGithubAccountRefString } from '../../../shared/github/github-account-ref'
import type { Repo } from '../../../shared/repository/repo-types'

type RepoAccountUpdates = Partial<
  Pick<Repo, 'githubAccountRef' | 'claudeAccountId' | 'codexAccountId'>
> & { ghAccount?: GhAccountBinding | null }

/** Clears emptied account selections in place and drops malformed ones. */
export function normalizeRepoAccountUpdates(updates: RepoAccountUpdates): void {
  if ('githubAccountRef' in updates) {
    const value = updates.githubAccountRef
    if (value === null) {
      updates.githubAccountRef = undefined
    } else if (value !== undefined && !isValidGithubAccountRefString(value)) {
      delete updates.githubAccountRef
    }
  }
  for (const field of ['claudeAccountId', 'codexAccountId'] as const) {
    if (!(field in updates)) {
      continue
    }
    const value = updates[field] as unknown
    if (value === null || (typeof value === 'string' && !value.trim())) {
      updates[field] = undefined
    } else if (typeof value !== 'string' || value.length > 200) {
      delete updates[field]
    }
  }
  // Null clears the binding; malformed values must not become account selections.
  if ('ghAccount' in updates) {
    if (updates.ghAccount == null) {
      updates.ghAccount = null
    } else {
      const normalized = normalizeGhAccountBinding(updates.ghAccount)
      if (!normalized) {
        delete updates.ghAccount
      } else {
        updates.ghAccount = normalized
      }
    }
  }
}
