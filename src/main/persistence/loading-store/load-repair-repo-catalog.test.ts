import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import {
  getDefaultPersistedState,
  getDefaultWorkspaceSession
} from '../../../shared/orca-profiles/constants'
import {
  closeTestStores,
  createStore,
  makeRepo,
  readPersistedState,
  testState,
  writeDataFile
} from '../persistence-test-harness'

vi.mock('electron', () => ({
  app: { getPath: () => testState.dir },
  safeStorage: { isEncryptionAvailable: () => false }
}))

const WORKTREE = 'kept::/repos/kept'

beforeEach(() => {
  testState.dir = mkdtempSync(join(tmpdir(), 'orca-load-repair-'))
})

afterEach(async () => {
  await closeTestStores()
  rmSync(testState.dir, { recursive: true, force: true })
})

it('lists repo removals and additions after a load that repaired terminal tabs', () => {
  writeDataFile({
    ...getDefaultPersistedState(testState.dir),
    repos: [
      makeRepo({ id: 'kept', path: '/repos/kept' }),
      makeRepo({ id: 'removed', path: '/repos/removed' })
    ],
    workspaceSession: {
      ...getDefaultWorkspaceSession(),
      tabsByWorktree: {
        [WORKTREE]: [
          {
            id: 'tab-unattached',
            ptyId: null,
            worktreeId: WORKTREE,
            title: 'Terminal',
            customTitle: null,
            color: null,
            sortOrder: 0,
            createdAt: 1
          }
        ]
      }
    }
  })
  const store = createStore()
  expect(store.getWorkspaceSession().tabsByWorktree[WORKTREE]).toEqual([])

  store.removeProjectForHost({ id: 'removed', executionHostId: 'local' })
  store.addRepo(makeRepo({ id: 'added', path: '/repos/added' }))

  expect(store.getRepos().map((repo) => repo.id)).toEqual(['kept', 'added'])
  store.flushOrThrow()
  const saved = readPersistedState()
  expect(saved.repos.map((repo) => repo.id)).toEqual(['kept', 'added'])
  expect(saved.workspaceSession.tabsByWorktree[WORKTREE]).toEqual([])
})
