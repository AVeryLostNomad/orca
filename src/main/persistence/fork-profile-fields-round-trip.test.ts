import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { installFakeAppEnvironment } from '../../../config/scripts/test-runtime/environment/vitest-host-ports-setup'
import {
  closeTestStores,
  createStore,
  readPersistedState,
  testState,
  writeDataFile
} from './persistence-test-harness'

vi.mock('electron', () => ({
  app: { getPath: () => testState.dir },
  safeStorage: { isEncryptionAvailable: () => false }
}))

const WORKTREE = 'repo-1::/projects/app'

const REPO = {
  id: 'repo-1',
  path: '/projects/app',
  displayName: 'App',
  badgeColor: '#123456',
  addedAt: 1,
  kind: 'git',
  projectGroupId: 'group-1',
  repoIcon: { type: 'fontawesome', name: 'rocket', style: 'solid' },
  codeServerWorkspaceFile: 'app.code-workspace',
  githubAccountRef: 'gh:github.com/me',
  claudeAccountId: 'claude-1',
  codexAccountId: 'codex-1',
  isPrototype: true
}

const GROUP = {
  id: 'group-1',
  name: 'Platform',
  parentPath: '/projects',
  connectionId: null,
  parentGroupId: null,
  createdFrom: 'manual',
  tabOrder: 0,
  isCollapsed: false,
  color: '#abcdef',
  icon: { type: 'letters', text: 'PL' },
  githubAccountRef: 'gh:github.com/team',
  claudeAccountId: 'claude-2',
  codexAccountId: 'codex-2',
  createdAt: 1,
  updatedAt: 1
}

const SESSION = {
  activeRepoId: 'repo-1',
  activeWorktreeId: WORKTREE,
  activeTabId: null,
  tabsByWorktree: {},
  terminalLayoutsByTabId: {},
  openFilesByWorktree: {
    [WORKTREE]: [
      {
        filePath: '/projects/app/notes.md',
        relativePath: 'notes.md',
        worktreeId: WORKTREE,
        language: 'markdown',
        executionHostId: 'local',
        alwaysAutoSave: true,
        workspaceNotesOwnerId: WORKTREE,
        isScratch: true
      }
    ]
  },
  codeServerTabsByWorktree: {
    [WORKTREE]: [
      { id: 'code-1', worktreeId: WORKTREE, folderPath: '/projects/app', label: 'VS Code' }
    ]
  },
  activeCodeServerTabIdByWorktree: { [WORKTREE]: 'code-1' },
  dataStudioTabsByWorktree: {
    [WORKTREE]: [
      {
        id: 'data-1',
        worktreeId: WORKTREE,
        repoId: 'repo-1',
        folderPath: '/projects/app',
        label: 'Data Studio'
      }
    ]
  },
  activeDataStudioTabIdByWorktree: { [WORKTREE]: 'data-1' },
  activeTabTypeByWorktree: { [WORKTREE]: 'vscode' },
  unifiedTabs: { [WORKTREE]: [tabRow('code-1', 'vscode'), tabRow('data-1', 'datastudio')] },
  tabGroups: {
    [WORKTREE]: [
      {
        id: 'tabs-1',
        worktreeId: WORKTREE,
        activeTabId: 'code-1',
        tabOrder: ['code-1', 'data-1']
      }
    ]
  }
}

function tabRow(id: string, contentType: 'vscode' | 'datastudio') {
  return {
    id,
    entityId: id,
    groupId: 'tabs-1',
    worktreeId: WORKTREE,
    contentType,
    label: id,
    customLabel: null,
    color: null,
    sortOrder: 0,
    createdAt: 1
  }
}

const SETTINGS = {
  commandBar: { searchFiles: false },
  unityExplorerDefaultScope: 'whole-folder',
  lspDisabledServers: ['typescript'],
  appThemeDark: 'theme-1',
  githubPatAccounts: [{ id: 'pat-1', login: 'me', host: 'github.com' }]
}

beforeEach(() => {
  testState.dir = mkdtempSync(join(tmpdir(), 'orca-fork-profile-fields-'))
  installFakeAppEnvironment({ getPath: () => testState.dir })
})

afterEach(async () => {
  await closeTestStores()
  rmSync(testState.dir, { recursive: true, force: true })
})

it('loads and saves back every field only this fork writes', async () => {
  writeDataFile({
    schemaVersion: 1,
    repos: [REPO],
    projectGroups: [GROUP],
    worktreeMeta: {},
    settings: { ...SETTINGS, notifications: { subagentTaskComplete: true } },
    ui: { rightSidebarTab: 'unity' },
    githubCache: { pr: {}, issue: {} },
    workspaceSession: SESSION
  })

  const store = createStore()
  expect(store.getRepos()[0]).toMatchObject(REPO)
  store.updateUI({ sidebarWidth: 321 })
  await store.flushAsync()
  await closeTestStores()

  const saved = readPersistedState()
  expect(saved.repos[0]).toMatchObject(REPO)
  expect(saved.projectGroups?.[0]).toMatchObject(GROUP)
  expect(saved.workspaceSession).toMatchObject(SESSION)
  expect(saved.settings).toMatchObject(SETTINGS)
  expect(saved.settings.notifications.subagentTaskComplete).toBe(true)
  expect(saved.ui.rightSidebarTab).toBe('unity')
})
