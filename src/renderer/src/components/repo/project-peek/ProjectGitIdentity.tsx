import React from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import type { GitAuthorIdentity } from '../../../../../shared/git-author-identity'
import {
  getRepoExecutionHostId,
  LOCAL_EXECUTION_HOST_ID
} from '../../../../../shared/execution-host/execution-host'
import { parseGithubAccountRef } from '../../../../../shared/github/github-account-ref'
import { resolveProjectAccountPin } from '../../../../../shared/project-account-pins'
import type { Repo } from '../../../../../shared/repository/repo-types'
import {
  RepositoryGithubAccountControl,
  type RepositoryGithubAccountUpdate
} from '../../settings/RepositoryGithubAccountControl'

/** The author commits get from the account, or null while unknown. */
function useAccountCommitIdentity(accountRef: string | null): GitAuthorIdentity | null {
  const [resolved, setResolved] = React.useState<{
    accountRef: string
    identity: GitAuthorIdentity | null
  } | null>(null)
  React.useEffect(() => {
    if (!accountRef) {
      return
    }
    let cancelled = false
    window.api.gh
      .resolveAuthorIdentity({ accountRef })
      .catch(() => null)
      .then((identity) => {
        if (!cancelled) {
          setResolved({ accountRef, identity })
        }
      })
    return () => {
      cancelled = true
    }
  }, [accountRef])
  return resolved && resolved.accountRef === accountRef ? resolved.identity : null
}

/** The account this project signs in and commits as, with the author its commits will carry. */
export function ProjectGitIdentity({
  repo,
  updateRepo
}: {
  repo: Repo
  updateRepo: (repoId: string, updates: RepositoryGithubAccountUpdate) => void
}): React.JSX.Element {
  const t = useTranslate()
  const projectGroups = useAppStoreKey('projectGroups')
  const isLocal = getRepoExecutionHostId(repo) === LOCAL_EXECUTION_HOST_ID
  const pin = resolveProjectAccountPin(repo, projectGroups, 'githubAccountRef').value
  const account = parseGithubAccountRef(pin)
  // Only a github.com login resolves to the same author Git is given; say nothing for the rest.
  const identity = useAccountCommitIdentity(
    isLocal && account?.kind === 'gh-cli' && account.host === 'github.com' ? pin : null
  )
  const author = identity ? `${identity.name} <${identity.email}>` : null
  const hint = author
    ? t('auto.components.repo.ProjectPeek.commitsAs', 'Commits as {{author}}', { author })
    : isLocal && !account
      ? t('auto.components.repo.ProjectPeek.commitsAsGitConfig', 'Commits use your Git config')
      : null
  return (
    <div className="space-y-1.5 px-3 pt-1 pb-2">
      <div className="text-2xs font-medium text-muted-foreground">
        {t('auto.components.repo.ProjectPeek.gitIdentity', 'Git identity')}
      </div>
      <RepositoryGithubAccountControl compact repo={repo} updateRepo={updateRepo} />
      {/* Reserves its line so the card does not jump when the author arrives. */}
      <div
        className="h-4 truncate text-2xs leading-4 text-muted-foreground"
        title={author ?? undefined}
      >
        {hint}
      </div>
    </div>
  )
}
