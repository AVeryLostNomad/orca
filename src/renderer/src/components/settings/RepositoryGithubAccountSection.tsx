import type { Repo } from '../../../../shared/repository/repo-types'
import { Label } from '../ui/label'
import { SearchableSetting } from './section-layout/SearchableSetting'
import { useTranslate } from '@/i18n/use-translate'
import { searchKeywords } from './search/settings-search-keywords'
import {
  RepositoryGithubAccountControl,
  type RepositoryGithubAccountUpdate
} from './RepositoryGithubAccountControl'

type RepositoryGithubAccountSectionProps = {
  repo: Repo
  updateRepo: (repoId: string, updates: RepositoryGithubAccountUpdate) => void
  forceVisible?: boolean
}

export function RepositoryGithubAccountSection({
  repo,
  updateRepo,
  forceVisible
}: RepositoryGithubAccountSectionProps): React.JSX.Element {
  const t = useTranslate()
  const title = t('auto.components.settings.RepositoryGithubAccountSection.title', 'GitHub Account')
  return (
    <SearchableSetting
      title={title}
      description={t(
        'auto.components.settings.RepositoryGithubAccountSection.description',
        'Pin the GitHub account Orca uses for this project.'
      )}
      keywords={searchKeywords([
        repo.displayName,
        'github',
        'gh',
        'account',
        'token',
        'pat',
        'auth',
        {
          key: 'auto.components.settings.repository.search.githubAccount',
          fallback: 'github account'
        },
        {
          key: 'auto.components.settings.repository.search.personalAccessToken',
          fallback: 'personal access token'
        }
      ])}
      className="space-y-2"
      forceVisible={forceVisible}
    >
      <Label className="text-sm font-semibold">{title}</Label>
      <p className="text-sm text-muted-foreground">
        {t(
          'auto.components.settings.RepositoryGithubAccountSection.explainer',
          "Issues, pull requests, and terminals opened in this project authenticate as the pinned account. Terminals get a scoped GH_TOKEN, so `gh auth switch` inside them has no effect. Unset projects inherit their project group's account."
        )}
      </p>
      <RepositoryGithubAccountControl repo={repo} updateRepo={updateRepo} />
    </SearchableSetting>
  )
}
