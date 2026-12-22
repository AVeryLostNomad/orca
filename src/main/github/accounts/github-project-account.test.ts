import { afterEach, describe, expect, it } from 'vitest'
import type { ProjectGroup } from '../../../shared/project/groups/project-group-types'
import type { Repo } from '../../../shared/repository/repo-types'
import { githubApiRepositoryProbeCacheKey } from '../repositories/github-api-repository-probe'
import { ghRepoExecOptions, githubRepoContext } from '../repositories/github-repository-identity'
import { installGitHubProjectAccounts } from './github-project-account'

const SSH_REPO: Repo = {
  id: 'remote',
  path: '/remote/repo',
  displayName: 'remote',
  badgeColor: '#fff',
  addedAt: 0,
  kind: 'git',
  connectionId: 'ssh-1',
  projectGroupId: 'group-1'
}

function installGroupAccount(githubAccountRef: string): void {
  const group: ProjectGroup = {
    id: 'group-1',
    name: 'Work',
    parentPath: null,
    parentGroupId: null,
    createdFrom: 'manual',
    tabOrder: 0,
    isCollapsed: false,
    color: null,
    connectionId: 'ssh-1',
    createdAt: 0,
    updatedAt: 0,
    githubAccountRef
  }
  installGitHubProjectAccounts({ getRepos: () => [SSH_REPO], getProjectGroups: () => [group] })
}

const sshOptions = () => ghRepoExecOptions(githubRepoContext(SSH_REPO.path, 'ssh-1'))

describe('gh calls for an SSH project, which run without a folder to look the account up by', () => {
  afterEach(() => {
    installGitHubProjectAccounts(null)
  })

  it("carry the group's gh login", () => {
    installGroupAccount('gh:github.com:work')

    expect(sshOptions()).toEqual({ ghAccount: { host: 'github.com', user: 'work' } })
  })

  it("carry the group's stored token", () => {
    installGroupAccount('pat:token-1')

    expect(sshOptions()).toEqual({ patAccountRef: 'pat:token-1' })
  })

  it('do not reuse a repository answer another stored token could see', () => {
    const cacheKey = () =>
      githubApiRepositoryProbeCacheKey(SSH_REPO.path, 'origin', 'ssh-1', {}, 'none')
    installGroupAccount('pat:token-1')
    const first = cacheKey()
    installGroupAccount('pat:token-2')

    expect(cacheKey()).not.toBe(first)
  })
})
