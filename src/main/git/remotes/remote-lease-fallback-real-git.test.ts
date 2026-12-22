import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { gitPush } from './remote'

describe('force-with-lease push after the remote branch changed (real Git)', () => {
  let root = ''
  let repo = ''
  let remote = ''

  function git(cwd: string, ...args: string[]): string {
    return execFileSync('git', args, {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe']
    }).trim()
  }

  function clone(name: string): string {
    const path = join(root, name)
    git(root, 'clone', '-q', remote, path)
    git(path, 'config', 'user.name', 'Orca Test')
    git(path, 'config', 'user.email', 'orca@example.test')
    git(path, 'config', 'commit.gpgSign', 'false')
    return path
  }

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'orca-lease-fallback-'))
    vi.stubEnv('GIT_CONFIG_GLOBAL', join(root, 'no-global-gitconfig'))
    vi.stubEnv('GIT_CONFIG_NOSYSTEM', '1')
    remote = join(root, 'remote.git')
    git(root, 'init', '-q', '--bare', '-b', 'main', remote)
    repo = clone('repo')
    git(repo, 'checkout', '-q', '-b', 'feature')
    git(repo, 'commit', '-q', '--allow-empty', '-m', 'first')
    git(repo, 'push', '-q', '--set-upstream', 'origin', 'feature')
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    rmSync(root, { recursive: true, force: true })
  })

  it('publishes the branch again when it was deleted on the remote', async () => {
    git(remote, 'update-ref', '-d', 'refs/heads/feature')
    git(repo, 'commit', '-q', '--allow-empty', '--amend', '-m', 'rewritten')

    await gitPush(repo, false, undefined, { forceWithLease: true })

    expect(git(remote, 'rev-parse', 'feature')).toBe(git(repo, 'rev-parse', 'HEAD'))
  })

  it("keeps someone else's newer commits", async () => {
    const other = clone('other')
    git(other, 'checkout', '-q', 'feature')
    git(other, 'commit', '-q', '--allow-empty', '-m', 'theirs')
    git(other, 'push', '-q', 'origin', 'feature')
    git(repo, 'commit', '-q', '--allow-empty', '--amend', '-m', 'rewritten')

    await expect(gitPush(repo, false, undefined, { forceWithLease: true })).rejects.toThrow(
      'the remote branch changed since your last fetch'
    )
    expect(git(remote, 'log', '-1', '--format=%s', 'feature')).toBe('theirs')
  })
})
