import type { ProjectGroup } from '../../shared/project/groups/project-group-types'
import { getRepoRoutingConnectionId } from '../../shared/execution-host/execution-host'
import type { Repo } from '../../shared/repository/repo-types'
import {
  ghTokenEnvVarForHost,
  type GhAccountBinding
} from '../../shared/github/accounts/account-binding'
import {
  parseGithubAccountRef,
  type GithubAccountRef,
  type GithubPatAccountMeta
} from '../../shared/github/github-account-ref'
import { applyInheritedProjectAccountPins } from '../../shared/project-account-pins'
import { ghExecFileAsync } from '../git/command-runner/hosted-cli/gh-exec-file'
import type { GhAccountToken, GitAccountCredential } from '../git/command-runner/github-account-env'
import { findRepoForCwd } from '../project-accounts/repo-for-cwd'
import {
  createGhBoundAccountUnavailableError,
  invalidateGhAccountTokenCache,
  resolveGhAccountToken
} from './accounts/gh-account-token'
import { loadGithubPatToken } from './github-pat-store'

/** Maps a spawn cwd to its project's GitHub account and materializes that account's credentials. */

type ProjectAccountStore = {
  getRepos: () => Repo[]
  getProjectGroups?: () => ProjectGroup[]
  getSettings?: () => { githubPatAccounts?: GithubPatAccountMeta[] }
}

let accountStore: ProjectAccountStore | null = null

export function configureGithubAccountEnv(store: ProjectAccountStore | null): void {
  accountStore = store
}

// ── cwd → account ref ────────────────────────────────────────────────

/** Repos whose pins include what they inherit from their project group. */
function reposWithEffectivePins(): Repo[] {
  return accountStore
    ? applyInheritedProjectAccountPins(
        accountStore.getRepos(),
        accountStore.getProjectGroups?.() ?? []
      )
    : []
}

export function githubAccountRefForCwd(cwd: string | undefined): string | null {
  if (!cwd) {
    return null
  }
  // A local process never runs in an SSH project, even when both hosts use the same path.
  const localRepos = reposWithEffectivePins().filter((repo) => !getRepoRoutingConnectionId(repo))
  return findRepoForCwd(localRepos, cwd)?.githubAccountRef ?? null
}

/** A keyring pin as a gh binding, so gh calls fail closed instead of using another login. */
export function githubAccountBindingForCwd(cwd: string | undefined): GhAccountBinding | null {
  const ref = parseGithubAccountRef(githubAccountRefForCwd(cwd))
  return ref?.kind === 'gh-cli' ? { host: ref.host, user: ref.user } : null
}

function patAccountMeta(id: string): GithubPatAccountMeta | undefined {
  return accountStore?.getSettings?.().githubPatAccounts?.find((account) => account.id === id)
}

function accountHostForRef(ref: GithubAccountRef): string {
  return ref.kind === 'gh-cli' ? ref.host : (patAccountMeta(ref.id)?.host ?? 'github.com')
}

function accountNameForRef(ref: GithubAccountRef): string {
  return ref.kind === 'gh-cli' ? ref.user : (patAccountMeta(ref.id)?.label ?? 'saved token')
}

// ── token resolution + cache ─────────────────────────────────────────

const tokenCache = new Map<string, string>()
const tokenInFlight = new Map<string, Promise<string | null>>()

export function invalidateGithubAccountToken(refString: string): void {
  tokenCache.delete(refString)
  tokenInFlight.delete(refString)
  // A replaced token may belong to someone else, so its cached name and email go too.
  identityCache.delete(refString)
  identityInFlight.delete(refString)
  loginCache.delete(refString)
  const ref = parseGithubAccountRef(refString)
  if (ref?.kind === 'gh-cli') {
    invalidateGhAccountTokenCache(ref)
  }
}

/** @internal - exposed for tests only */
export function _resetGithubAccountEnv(): void {
  tokenCache.clear()
  tokenInFlight.clear()
  identityCache.clear()
  identityInFlight.clear()
  loginCache.clear()
  accountStore = null
}

async function readAccountToken(ref: GithubAccountRef): Promise<string | null> {
  try {
    return ref.kind === 'pat'
      ? await loadGithubPatToken(ref.id)
      : await resolveGhAccountToken({ host: ref.host, user: ref.user })
  } catch (error) {
    console.warn(
      `[github-account] ${accountNameForRef(ref)}@${accountHostForRef(ref)} is unavailable:`,
      error instanceof Error ? error.message : error
    )
    return null
  }
}

/** Null when the account is signed out or its saved token is unreadable; callers must not go ambient. */
export async function resolveGithubAccountToken(refString: string): Promise<string | null> {
  const cached = tokenCache.get(refString)
  if (cached) {
    return cached
  }
  const inFlight = tokenInFlight.get(refString)
  if (inFlight) {
    return inFlight
  }
  const ref = parseGithubAccountRef(refString)
  if (!ref) {
    return null
  }
  const promise = readAccountToken(ref)
  tokenInFlight.set(refString, promise)
  try {
    const token = await promise
    // An invalidation while this read ran retires its result.
    if (token && tokenInFlight.get(refString) === promise) {
      tokenCache.set(refString, token)
    }
    return token
  } finally {
    if (tokenInFlight.get(refString) === promise) {
      tokenInFlight.delete(refString)
    }
  }
}

/** The token for a gh call under this account; throws when the account cannot supply one. */
export async function requireGithubAccountToken(refString: string): Promise<GhAccountToken> {
  const ref = parseGithubAccountRef(refString)
  const token = ref ? await resolveGithubAccountToken(refString) : null
  if (!ref || !token) {
    throw createGhBoundAccountUnavailableError({
      host: ref ? accountHostForRef(ref) : '?',
      user: ref ? accountNameForRef(ref) : '?'
    })
  }
  return { ref: refString, token, host: accountHostForRef(ref) }
}

/** Null only for projects without a pinned account. */
export async function githubAccountTokenForCwd(
  cwd: string | undefined
): Promise<GhAccountToken | null> {
  const ref = githubAccountRefForCwd(cwd)
  return ref ? requireGithubAccountToken(ref) : null
}

/** Null only for projects without a pinned account; a null token means the account is unavailable. */
export async function githubAccountGitCredentialForCwd(
  cwd: string | undefined
): Promise<GitAccountCredential | null> {
  const refString = githubAccountRefForCwd(cwd)
  const ref = parseGithubAccountRef(refString)
  if (!refString || !ref) {
    return null
  }
  return {
    ref: refString,
    token: await resolveGithubAccountToken(refString),
    host: accountHostForRef(ref),
    account: accountNameForRef(ref)
  }
}

// ── commit identity resolution + cache ───────────────────────────────

export type GithubAccountCommitIdentity = { name: string; email: string }

const identityCache = new Map<string, GithubAccountCommitIdentity>()
const identityInFlight = new Map<string, Promise<GithubAccountCommitIdentity | null>>()
// The same `gh api user` profile fetch yields the login; PAT pins need it for branch prefixes.
const loginCache = new Map<string, string>()

async function fetchAccountCommitIdentity(
  refString: string
): Promise<GithubAccountCommitIdentity | null> {
  const parsed = parseGithubAccountRef(refString)
  const token = parsed ? await resolveGithubAccountToken(refString) : null
  if (!parsed || !token) {
    return null
  }
  const host = accountHostForRef(parsed)
  try {
    const { stdout } = await ghExecFileAsync(['api', '--hostname', host, 'user'], {
      skipAccountEnv: true,
      env: { ...process.env, [ghTokenEnvVarForHost(host)]: token }
    })
    const user = JSON.parse(stdout) as {
      login?: unknown
      id?: unknown
      name?: unknown
      email?: unknown
    }
    const login = typeof user.login === 'string' && user.login ? user.login : null
    if (!login) {
      return null
    }
    loginCache.set(refString, login)
    const name = typeof user.name === 'string' && user.name.trim() ? user.name.trim() : login
    // GitHub maps the id+login noreply form to accounts created after 2017.
    const email =
      typeof user.email === 'string' && user.email
        ? user.email
        : typeof user.id === 'number'
          ? `${user.id}+${login}@users.noreply.github.com`
          : `${login}@users.noreply.github.com`
    return { name, email }
  } catch {
    // gh missing or API unreachable: commits use the repo's git config.
    return null
  }
}

export async function resolveGithubAccountCommitIdentity(
  refString: string
): Promise<GithubAccountCommitIdentity | null> {
  const cached = identityCache.get(refString)
  if (cached) {
    return cached
  }
  const inFlight = identityInFlight.get(refString)
  if (inFlight) {
    return inFlight
  }
  const promise = fetchAccountCommitIdentity(refString)
  identityInFlight.set(refString, promise)
  try {
    const identity = await promise
    if (identity && identityInFlight.get(refString) === promise) {
      identityCache.set(refString, identity)
    }
    return identity
  } finally {
    if (identityInFlight.get(refString) === promise) {
      identityInFlight.delete(refString)
    }
  }
}

/** The pinned account's author/committer identity, or null so git uses the repo's configured one. */
export async function githubAccountCommitIdentityForCwd(
  cwd: string | undefined
): Promise<GithubAccountCommitIdentity | null> {
  const ref = githubAccountRefForCwd(cwd)
  return ref ? resolveGithubAccountCommitIdentity(ref) : null
}

/** The pinned account's GitHub login (branch-prefix source), or null when the project has no pin. */
export async function githubAccountLoginForCwd(cwd: string | undefined): Promise<string | null> {
  const refString = githubAccountRefForCwd(cwd)
  const parsed = parseGithubAccountRef(refString)
  if (!refString || !parsed) {
    return null
  }
  if (parsed.kind === 'gh-cli') {
    return parsed.user
  }
  await resolveGithubAccountCommitIdentity(refString)
  return loginCache.get(refString) ?? null
}

// ── terminals: environment assembly is synchronous, so it reads only warm values ──

const TERMINAL_ACCOUNT_WAIT_MS = 3_000

/** Lets a terminal opened before its account token is warm wait for it instead of using another login. */
export async function awaitGithubAccountTerminalToken(cwd: string | undefined): Promise<void> {
  const ref = githubAccountRefForCwd(cwd)
  if (!ref || tokenCache.has(ref)) {
    return
  }
  let timer: ReturnType<typeof setTimeout> | undefined
  const waited = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, TERMINAL_ACCOUNT_WAIT_MS)
  })
  await Promise.race([resolveGithubAccountToken(ref), waited])
  clearTimeout(timer)
}

export function cachedGithubAccountCommitIdentityForCwd(
  cwd: string | undefined
): GithubAccountCommitIdentity | null {
  const ref = githubAccountRefForCwd(cwd)
  if (!ref) {
    return null
  }
  const cached = identityCache.get(ref)
  if (!cached) {
    // The next terminal in this project hits the cache.
    void resolveGithubAccountCommitIdentity(ref)
  }
  return cached ?? null
}

export function cachedGithubAccountTokenForCwd(
  cwd: string | undefined
): { token: string; host: string } | null {
  const refString = githubAccountRefForCwd(cwd)
  const ref = parseGithubAccountRef(refString)
  if (!refString || !ref) {
    return null
  }
  const token = tokenCache.get(refString)
  if (!token) {
    void resolveGithubAccountToken(refString)
    return null
  }
  return { token, host: accountHostForRef(ref) }
}

/** Resolve every pinned account's token and identity ahead of terminal spawns. */
export function prewarmGithubAccountTokens(): void {
  const refs = new Set(reposWithEffectivePins().flatMap((repo) => repo.githubAccountRef ?? []))
  for (const ref of refs) {
    void resolveGithubAccountCommitIdentity(ref)
  }
}
