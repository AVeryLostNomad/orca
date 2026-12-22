import { beforeEach, expect, it, vi } from 'vitest'

const { hub, sessions } = vi.hoisted(() => {
  const sessions = new Map<string, object>()
  const sessionOf = (partition: string): object => {
    const existing = sessions.get(partition) ?? {}
    sessions.set(partition, existing)
    return existing
  }
  return {
    sessions: sessionOf,
    hub: {
      installBrowserSessionPartitionPoliciesSync: vi.fn((profile: { partition: string }) =>
        sessionOf(profile.partition)
      ),
      installBrowserSessionPartitionPolicies: vi.fn(async () => {})
    }
  }
})
vi.mock('../../browser/hub/browser-hub-loader', () => ({ loadBrowserHub: async () => hub }))

import {
  admitEmbeddedWorkbenchPartition,
  isEmbeddedWorkbenchPartition,
  isEmbeddedWorkbenchSession
} from './embedded-workbench-partitions'

const PARTITION = 'persist:orca-vscode-test'
const admit = (): Promise<void> =>
  admitEmbeddedWorkbenchPartition({ id: 'test', label: 'Test', partition: PARTITION })

beforeEach(() => vi.clearAllMocks())

it('admits a partition only once its policies are installed', async () => {
  hub.installBrowserSessionPartitionPoliciesSync.mockImplementationOnce(() => {
    throw new Error('policy failed')
  })
  await expect(admit()).rejects.toThrow('policy failed')
  expect(isEmbeddedWorkbenchPartition(PARTITION)).toBe(false)

  await admit()
  expect(isEmbeddedWorkbenchPartition(PARTITION)).toBe(true)
  expect(isEmbeddedWorkbenchSession(sessions(PARTITION) as Electron.Session)).toBe(true)
  expect(isEmbeddedWorkbenchPartition('persist:orca-vscode-other')).toBe(false)
})
