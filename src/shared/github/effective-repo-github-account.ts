import type { ProjectGroup } from '../project/groups/project-group-types'
import { resolveProjectAccountPin } from '../project-account-pins'
import type { Repo } from '../repository/repo-types'
import { normalizeGhAccountBinding, type GhAccountBinding } from './accounts/account-binding'
import { parseGithubAccountRef } from './github-account-ref'

export type EffectiveRepoGithubAccount = {
  /** gh login every repo-scoped call must run as. */
  ghAccount?: GhAccountBinding
  /** Stored token pin (`pat:<id>`), which has no gh login to bind. */
  patAccountRef?: string
}

/** The project's own GitHub account, else its nearest group's, else the older per-repo gh binding. */
export function resolveEffectiveRepoGithubAccount(
  repo: Pick<
    Repo,
    'projectGroupId' | 'connectionId' | 'executionHostId' | 'githubAccountRef' | 'ghAccount'
  >,
  groups: readonly ProjectGroup[]
): EffectiveRepoGithubAccount {
  const pin = resolveProjectAccountPin(repo, groups, 'githubAccountRef').value
  const ref = parseGithubAccountRef(pin)
  if (ref?.kind === 'pat') {
    return { patAccountRef: `pat:${ref.id}` }
  }
  const ghAccount = normalizeGhAccountBinding(ref ?? repo.ghAccount)
  return ghAccount ? { ghAccount } : {}
}
