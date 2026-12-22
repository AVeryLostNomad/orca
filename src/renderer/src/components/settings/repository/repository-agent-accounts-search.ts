import type { Translate } from '@/i18n/use-translate'
import {
  getRepoExecutionHostId,
  LOCAL_EXECUTION_HOST_ID
} from '../../../../../shared/execution-host/execution-host'
import type { Repo } from '../../../../../shared/repository/repo-types'

/** Agent accounts are pinned only for projects on this computer. */
export function getRepositoryAgentAccountsSearchEntry(repo: Repo, t: Translate) {
  if (getRepoExecutionHostId(repo) !== LOCAL_EXECUTION_HOST_ID) {
    return undefined
  }
  return {
    title: t('auto.components.settings.RepositoryAgentAccountsSection.title', 'Agent Accounts'),
    description: t(
      'auto.components.settings.RepositoryAgentAccountsSection.description',
      'Pin the Claude and Codex accounts agents use in this project.'
    ),
    keywords: [repo.displayName, 'claude', 'codex', 'agent', 'account', 'personal', 'work']
  }
}
