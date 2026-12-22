import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  gitCommitIdentitySubcommand,
  gitNetworkSubcommand,
  invalidateGitAccountOnAuthFailure,
  resolveGitAccountForCommand,
  setGitAccountCredentialResolver,
  setGitAccountIdentityResolver,
  withGitAccountEnv,
  type GitAccountCredential
} from './command-runner/github-account-env'

describe('gitNetworkSubcommand', () => {
  it('identifies remote-touching subcommands, skipping global options', () => {
    expect(gitNetworkSubcommand(['push', 'origin', 'HEAD'])).toBe('push')
    expect(gitNetworkSubcommand(['pull'])).toBe('pull')
    expect(gitNetworkSubcommand(['-c', 'maintenance.auto=false', 'fetch', 'origin'])).toBe('fetch')
    expect(gitNetworkSubcommand(['ls-remote', '--heads', 'origin'])).toBe('ls-remote')
    expect(gitNetworkSubcommand(['clone', 'url'])).toBe('clone')
  })

  it('returns null for local subcommands', () => {
    expect(gitNetworkSubcommand(['status', '--porcelain'])).toBeNull()
    expect(gitNetworkSubcommand(['config', '--get', 'remote.pushDefault'])).toBeNull()
    expect(gitNetworkSubcommand(['-c', 'x=y', 'commit', '-m', 'fetch'])).toBeNull()
    expect(gitNetworkSubcommand([])).toBeNull()
  })
})

describe('gitCommitIdentitySubcommand', () => {
  it('identifies commit-creating subcommands', () => {
    expect(gitCommitIdentitySubcommand(['commit', '-m', 'x'])).toBe('commit')
    expect(gitCommitIdentitySubcommand(['-c', 'x=y', 'rebase', '--continue'])).toBe('rebase')
    expect(gitCommitIdentitySubcommand(['merge', '--no-ff', 'main'])).toBe('merge')
    expect(gitCommitIdentitySubcommand(['pull'])).toBe('pull')
    expect(gitCommitIdentitySubcommand(['stash', 'push'])).toBe('stash')
  })

  it('returns null for non-committing subcommands', () => {
    expect(gitCommitIdentitySubcommand(['status'])).toBeNull()
    expect(gitCommitIdentitySubcommand(['push', 'origin', 'HEAD'])).toBeNull()
    expect(gitCommitIdentitySubcommand(['ls-remote'])).toBeNull()
  })
})

describe('git network commands in a project with its own account', () => {
  const resolver = vi.fn<(cwd: string | undefined) => Promise<GitAccountCredential | null>>()
  const invalidator = vi.fn()
  let dir = ''

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'orca-git-account-'))
    resolver.mockReset()
    invalidator.mockReset()
    setGitAccountCredentialResolver(resolver, invalidator)
  })

  afterEach(() => {
    setGitAccountCredentialResolver(null)
    rmSync(dir, { recursive: true, force: true })
  })

  /** Asks real git for github.com credentials on a machine that is signed in to another account. */
  async function fillCredential(): Promise<{ ok: boolean; stdout: string; stderr: string }> {
    const globalConfig = join(dir, 'gitconfig')
    writeFileSync(
      globalConfig,
      '[credential]\n\thelper = "!f() { echo username=other; echo password=other-token; }; f"\n'
    )
    const account = await resolveGitAccountForCommand(['fetch', 'origin'], '/repo', undefined)
    const { env } = withGitAccountEnv(
      {
        env: {
          ...process.env,
          GIT_CONFIG_GLOBAL: globalConfig,
          GIT_CONFIG_NOSYSTEM: '1',
          GIT_TERMINAL_PROMPT: '0'
        }
      },
      account
    )
    const { status, stdout, stderr } = spawnSync('git', ['credential', 'fill'], {
      env,
      input: 'protocol=https\nhost=github.com\n\n',
      encoding: 'utf8'
    })
    return { ok: status === 0, stdout, stderr }
  }

  it("answers git with the project's account ahead of the machine's own login", async () => {
    resolver.mockResolvedValue({
      ref: 'gh:github.com:me',
      token: 'tok-1',
      host: 'github.com',
      account: 'me'
    })

    const { stdout } = await fillCredential()

    expect(resolver).toHaveBeenCalledWith('/repo')
    expect(stdout).toContain('password=tok-1')
  })

  it('refuses instead of using another login when the account is unavailable', async () => {
    resolver.mockResolvedValue({
      ref: 'gh:github.com:me',
      token: null,
      host: 'github.com',
      account: 'me'
    })

    const result = await fillCredential()

    expect(result.ok).toBe(false)
    expect(result.stdout).not.toContain('other-token')
    expect(result.stderr).toContain('me@github.com')
  })

  it("uses the machine's login for projects without an account", async () => {
    resolver.mockResolvedValue(null)

    expect((await fillCredential()).stdout).toContain('password=other-token')
  })

  it('does not look up an account for local commands', async () => {
    await resolveGitAccountForCommand(['status', '--porcelain'], '/repo', undefined)

    expect(resolver).not.toHaveBeenCalled()
  })

  it('drops the cached token only when GitHub refused it', async () => {
    resolver.mockResolvedValue({
      ref: 'pat:id-1',
      token: 'tok-stale',
      host: 'github.com',
      account: 'work'
    })
    const account = await resolveGitAccountForCommand(['push'], '/repo', undefined)

    invalidateGitAccountOnAuthFailure(new Error('fatal: Could not resolve host'), account)
    expect(invalidator).not.toHaveBeenCalled()

    invalidateGitAccountOnAuthFailure(new Error('fatal: Authentication failed for …'), account)
    expect(invalidator).toHaveBeenCalledWith('pat:id-1')
  })
})

describe('commit identity in a project with its own account', () => {
  const identityResolver = vi.fn()

  beforeEach(() => {
    identityResolver.mockReset()
    setGitAccountIdentityResolver(identityResolver)
  })

  afterEach(() => {
    setGitAccountIdentityResolver(null)
  })

  async function commitEnv(callerEnv: NodeJS.ProcessEnv): Promise<NodeJS.ProcessEnv> {
    const account = await resolveGitAccountForCommand(['commit', '-m', 'msg'], '/repo', callerEnv)
    return withGitAccountEnv({ env: callerEnv }, account).env
  }

  it('sets author and committer', async () => {
    identityResolver.mockResolvedValue({ name: 'Me Myself', email: 'me@example.com' })

    expect(await commitEnv({ PATH: '/bin' })).toMatchObject({
      GIT_AUTHOR_NAME: 'Me Myself',
      GIT_AUTHOR_EMAIL: 'me@example.com',
      GIT_COMMITTER_NAME: 'Me Myself',
      GIT_COMMITTER_EMAIL: 'me@example.com'
    })
  })

  it('keeps an identity the caller chose', async () => {
    const env = { GIT_AUTHOR_EMAIL: 'explicit@example.com' }

    expect(await commitEnv(env)).toBe(env)
    expect(identityResolver).not.toHaveBeenCalled()
  })

  it('leaves the environment alone for projects without an account', async () => {
    identityResolver.mockResolvedValue(null)
    const env = { PATH: '/bin' }

    expect(await commitEnv(env)).toBe(env)
  })
})
