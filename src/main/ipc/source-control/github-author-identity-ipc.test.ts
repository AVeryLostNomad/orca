import { beforeEach, describe, expect, it, vi } from 'vitest'

type Handler = (event: unknown, args: unknown) => unknown

const mocks = vi.hoisted(() => ({
  handlers: new Map<string, Handler>(),
  resolveGithubAuthorIdentity: vi.fn()
}))

vi.mock('electron', () => ({
  ipcMain: {
    handle: (channel: string, handler: Handler) => mocks.handlers.set(channel, handler),
    removeHandler: (channel: string) => mocks.handlers.delete(channel)
  },
  ipcRenderer: {
    invoke: async (channel: string, args: unknown) => {
      const handler = mocks.handlers.get(channel)
      if (!handler) {
        throw new Error(`No handler registered for '${channel}'`)
      }
      return handler({}, args)
    }
  }
}))
vi.mock('../../github/github-author-identity', () => ({
  resolveGithubAuthorIdentity: mocks.resolveGithubAuthorIdentity
}))

import { ghMutationsAndProjectsApi } from '../../../preload/api/github/gh-bridge-mutations-and-projects'
import { registerLazyGitHubSecondaryHandlers } from './lazy-github-secondary-handlers'

describe('GitHub author identity over IPC', () => {
  beforeEach(() => {
    mocks.handlers.clear()
    mocks.resolveGithubAuthorIdentity.mockReset()
    registerLazyGitHubSecondaryHandlers(
      {} as Parameters<typeof registerLazyGitHubSecondaryHandlers>[0]
    )
  })

  it('answers the preload call project creation makes for the selected account', async () => {
    const identity = { name: 'Work User', email: '123+work@users.noreply.github.com' }
    mocks.resolveGithubAuthorIdentity.mockResolvedValue(identity)

    await expect(
      ghMutationsAndProjectsApi.resolveAuthorIdentity({ accountRef: 'gh:github.com:work' })
    ).resolves.toEqual(identity)
    expect(mocks.resolveGithubAuthorIdentity).toHaveBeenCalledWith('gh:github.com:work')
  })
})
