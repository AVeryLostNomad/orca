import { afterEach, describe, expect, it } from 'vitest'
import type { GhAccountBinding } from '../../../shared/github/accounts/account-binding'
import { applyPinnedGhAccountBinding, setGhAccountResolvers } from './github-account-env'

const WORK = { host: 'github.com', user: 'work-login' }

function pinTo(bindingForCwd: (cwd: string | undefined) => GhAccountBinding | null): void {
  setGhAccountResolvers({
    bindingForCwd,
    tokenForCwd: async () => null,
    tokenForRef: async (ref) => ({ ref, token: 'token', host: 'github.com' }),
    invalidate: () => {}
  })
}

describe('applyPinnedGhAccountBinding', () => {
  afterEach(() => {
    setGhAccountResolvers(null)
  })

  it('routes a keyring pin through the host-pinned bound-account path', () => {
    pinTo((cwd) => (cwd === '/repo' ? WORK : null))

    expect(applyPinnedGhAccountBinding(['pr', 'list'], { cwd: '/repo' })).toEqual({
      cwd: '/repo',
      ghAccount: WORK,
      skipAccountEnv: true,
      host: 'github.com'
    })
  })

  it('leaves stored-token pins and unpinned repos on the token path', () => {
    pinTo(() => null)
    const unpinned = { cwd: '/repo' }
    const storedToken = { cwd: '/repo', patAccountRef: 'pat:1' }

    expect(applyPinnedGhAccountBinding(['pr', 'list'], unpinned)).toBe(unpinned)
    expect(applyPinnedGhAccountBinding(['pr', 'list'], storedToken)).toBe(storedToken)
  })

  it('never overrides a caller token or an auth subcommand', () => {
    pinTo(() => WORK)
    const withToken = { cwd: '/repo', env: { GH_TOKEN: 'explicit' } }
    const authProbe = { cwd: '/repo' }

    expect(applyPinnedGhAccountBinding(['pr', 'list'], withToken)).toBe(withToken)
    expect(applyPinnedGhAccountBinding(['auth', 'token'], authProbe)).toBe(authProbe)
  })

  it("prefers the caller's resolved account over the folder's and pins its host", () => {
    pinTo(() => WORK)
    const binding = { host: 'GHE.Example.com', user: 'me' }

    expect(
      applyPinnedGhAccountBinding(['pr', 'list'], { cwd: '/repo', ghAccount: binding })
    ).toMatchObject({ ghAccount: binding, host: 'ghe.example.com', skipAccountEnv: true })
  })
})
