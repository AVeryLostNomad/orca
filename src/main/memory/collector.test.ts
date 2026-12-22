import { afterEach, expect, it, vi } from 'vitest'
import type { ProcIndex } from './process-index'
import { registerPty, unregisterPty } from './pty-registry'
import { collectMemorySnapshot } from './collector'

const hostProcessMock = vi.hoisted(() => ({
  index: {
    byPid: new Map(),
    childrenOf: new Map(),
    hasPrivateMemory: false,
    memoryMetric: 'footprint'
  } satisfies ProcIndex
}))

vi.mock('../../shared/app-lifecycle/app-environment', () => ({
  getAppEnvironment: () => ({}),
  hasAppEnvironment: () => false
}))
const embeddedEditorPidsMock = vi.hoisted(() => vi.fn<() => number[]>(() => []))
vi.mock('../code-server/code-server-process-registry', () => ({
  getAllEmbeddedEditorPids: embeddedEditorPidsMock
}))
vi.mock('../bots/team-share/team-sharing-switch', () => ({ teamSharingOn: () => true }))
vi.mock('./host-process-index', () => ({
  enumerateHostProcesses: () => Promise.resolve(hostProcessMock.index)
}))
vi.mock('./host-memory', () => ({
  collectHostMemory: () =>
    Promise.resolve({
      totalMemory: 16 * 1024 ** 3,
      freeMemory: 4 * 1024 ** 3,
      availableMemory: 8 * 1024 ** 3,
      availableMemorySource: 'free-memory',
      usedMemory: 8 * 1024 ** 3,
      memoryUsagePercent: 50,
      cpuCoreCount: 8,
      loadAverage1m: 1
    })
}))
vi.mock('./electron-app-metrics', () => ({
  readElectronAppMetrics: () => ({
    app: {
      cpu: 1,
      memory: 100 * 1024 ** 2,
      main: { cpu: 1, memory: 100 * 1024 ** 2 },
      renderer: { cpu: 0, memory: 0 },
      other: { cpu: 0, memory: 0 }
    },
    browser: { cpu: 0, memory: 0 },
    hasBrowserProcesses: false
  })
}))

const registeredIds: string[] = []

afterEach(() => {
  for (const id of registeredIds.splice(0)) {
    unregisterPty(id)
  }
  hostProcessMock.index = {
    byPid: new Map(),
    childrenOf: new Map(),
    hasPrivateMemory: false,
    memoryMetric: 'footprint'
  }
  embeddedEditorPidsMock.mockReturnValue([])
})

it('rejects a sweep with an empty process table instead of reporting zero usage', async () => {
  const store = { getRepo: () => undefined, getWorktreeMeta: () => undefined }
  await expect(collectMemorySnapshot(store)).rejects.toThrow('memory_snapshot_unavailable')
})

it('omits PID-less terminals from worktree rows and counts them in unattributedTerminalCount', async () => {
  hostProcessMock.index = {
    byPid: new Map([
      [
        4200,
        {
          pid: 4200,
          ppid: 1,
          cpu: 2.5,
          memory: 64 * 1024 ** 2
        }
      ]
    ]),
    childrenOf: new Map([[1, [4200]]]),
    hasPrivateMemory: false,
    memoryMetric: 'footprint'
  }

  registerPty({
    ptyId: 'pty-measured',
    worktreeId: 'wt-1',
    sessionId: 'sess-measured',
    paneKey: 'pane-1',
    pid: 4200
  })
  registerPty({
    ptyId: 'pty-nopid-1',
    worktreeId: 'wt-2',
    sessionId: 'sess-nopid-1',
    paneKey: 'pane-2',
    pid: null
  })
  registerPty({
    ptyId: 'pty-nopid-2',
    worktreeId: null,
    sessionId: 'sess-nopid-2',
    paneKey: null,
    pid: null
  })
  registeredIds.push('pty-measured', 'pty-nopid-1', 'pty-nopid-2')

  const store = { getRepo: () => undefined, getWorktreeMeta: () => undefined }
  const snapshot = await collectMemorySnapshot(store)

  expect(snapshot.unattributedTerminalCount).toBe(2)
  expect(snapshot.worktrees).toHaveLength(1)
  expect(snapshot.worktrees[0].worktreeId).toBe('wt-1')
  expect(snapshot.worktrees[0].sessions).toHaveLength(1)
  expect(snapshot.worktrees[0].sessions[0].sessionId).toBe('sess-measured')
  expect(snapshot.worktrees[0].sessions[0].memory).toBe(64 * 1024 ** 2)

  unregisterPty('pty-nopid-1')
  unregisterPty('pty-nopid-2')
  const healthySnapshot = await collectMemorySnapshot(store)
  expect(healthySnapshot.unattributedTerminalCount).toBe(0)
})

it('drops a PID-less teammate terminal from its group and counts it unattributed once', async () => {
  hostProcessMock.index = {
    byPid: new Map([[4200, { pid: 4200, ppid: 1, cpu: 1, memory: 32 * 1024 ** 2 }]]),
    childrenOf: new Map([[1, [4200]]]),
    hasPrivateMemory: false,
    memoryMetric: 'footprint'
  }
  const teammateWorkspace = 'person:f-1:bot-1:usr_mate'
  registerPty({
    ptyId: 'pty-mate-live',
    worktreeId: teammateWorkspace,
    sessionId: null,
    paneKey: null,
    pid: 4200
  })
  registerPty({
    ptyId: 'pty-mate-nopid',
    worktreeId: teammateWorkspace,
    sessionId: null,
    paneKey: null,
    pid: null
  })
  registeredIds.push('pty-mate-live', 'pty-mate-nopid')

  const store = { getRepo: () => undefined, getWorktreeMeta: () => undefined }
  const snapshot = await collectMemorySnapshot(store)

  expect(snapshot.unattributedTerminalCount).toBe(1)
  const sessions = snapshot.teammates?.flatMap((group) => group.sessions) ?? []
  expect(sessions.map((session) => session.pid)).toEqual([4200])
  expect(sessions.some((session) => session.memory === 0)).toBe(false)
})

it('counts embedded editor subtrees once in the app footprint, after terminals claim theirs', async () => {
  const mib = 1024 ** 2
  hostProcessMock.index = {
    byPid: new Map([
      [500, { pid: 500, ppid: 1, cpu: 2, memory: 20 * mib }],
      [501, { pid: 501, ppid: 500, cpu: 3, memory: 10 * mib }],
      [502, { pid: 502, ppid: 500, cpu: 0, memory: 5 * mib }],
      [600, { pid: 600, ppid: 1, cpu: 1, memory: 40 * mib }]
    ]),
    childrenOf: new Map([
      [1, [500, 600]],
      [500, [501, 502]]
    ]),
    hasPrivateMemory: false,
    memoryMetric: 'footprint'
  }
  embeddedEditorPidsMock.mockReturnValue([500, 600])
  registerPty({ ptyId: 'pty-a', worktreeId: 'wt-1', sessionId: 's-a', paneKey: 'p-a', pid: 502 })
  registeredIds.push('pty-a')

  const store = { getRepo: () => undefined, getWorktreeMeta: () => undefined }
  const snapshot = await collectMemorySnapshot(store)

  expect(snapshot.app.editor.memory).toBe(70 * mib)
  expect(snapshot.app.memory).toBe(170 * mib)
  expect(snapshot.worktrees[0].memory).toBe(5 * mib)
  expect(snapshot.totalMemory).toBe(175 * mib)
})
