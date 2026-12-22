import {
  ghTokenEnvVarForHost,
  type GhAccountBinding
} from '../../../shared/github/accounts/account-binding'
import { isGitConfigEnvKey } from '../../../shared/git/commands/git-credential-prompt-env'
import { addWslEnvKeys } from '../../../shared/shell/wsl/wsl-env'
import { appendGitConfigEnv } from './git-environment/git-config-env'
import { applyGitEnvRecipe, type GitEnvRecipe } from './git-environment/git-process-env'

/** A null token means the project's account is unavailable; git must not use another login. */
export type GitAccountCredential = {
  ref: string
  token: string | null
  host: string
  account: string
}
export type GitAccountCommitIdentity = { name: string; email: string }
export type GhAccountToken = { ref: string; token: string; host: string }

type GitAccountCredentialResolver = (
  cwd: string | undefined
) => Promise<GitAccountCredential | null>
type GitAccountIdentityResolver = (
  cwd: string | undefined
) => Promise<GitAccountCommitIdentity | null>
type GhAccountResolvers = {
  bindingForCwd: (cwd: string | undefined) => GhAccountBinding | null
  /** Throws when the project's account cannot supply a token. */
  tokenForCwd: (cwd: string | undefined) => Promise<GhAccountToken | null>
  tokenForRef: (ref: string) => Promise<GhAccountToken>
  invalidate: (ref: string) => void
}

let gitAccountCredentialResolver: GitAccountCredentialResolver | null = null
let gitAccountTokenInvalidator: ((ref: string) => void) | null = null
let gitAccountIdentityResolver: GitAccountIdentityResolver | null = null
let ghAccountResolvers: GhAccountResolvers | null = null

export function setGitAccountCredentialResolver(
  resolver: GitAccountCredentialResolver | null,
  invalidator?: (ref: string) => void
): void {
  gitAccountCredentialResolver = resolver
  gitAccountTokenInvalidator = invalidator ?? null
}

export function setGitAccountIdentityResolver(resolver: GitAccountIdentityResolver | null): void {
  gitAccountIdentityResolver = resolver
}

export function setGhAccountResolvers(resolvers: GhAccountResolvers | null): void {
  ghAccountResolvers = resolvers
}

const NETWORK_GIT_SUBCOMMANDS = new Set(['push', 'pull', 'fetch', 'clone', 'ls-remote'])
const COMMIT_IDENTITY_GIT_SUBCOMMANDS = new Set([
  'commit',
  'merge',
  'rebase',
  'cherry-pick',
  'revert',
  'am',
  'pull',
  'tag',
  'stash'
])

function leadingGitSubcommand(args: readonly string[]): string | null {
  for (let index = 0; index < args.length; index++) {
    const arg = args[index]
    if (arg === '-c' || arg === '-C') {
      index++
      continue
    }
    if (!arg.startsWith('-')) {
      return arg
    }
  }
  return null
}

export function gitNetworkSubcommand(args: readonly string[]): string | null {
  const subcommand = leadingGitSubcommand(args)
  return subcommand !== null && NETWORK_GIT_SUBCOMMANDS.has(subcommand) ? subcommand : null
}

export function gitCommitIdentitySubcommand(args: readonly string[]): string | null {
  const subcommand = leadingGitSubcommand(args)
  return subcommand !== null && COMMIT_IDENTITY_GIT_SUBCOMMANDS.has(subcommand) ? subcommand : null
}

export const GIT_IDENTITY_ENV_KEYS = [
  'GIT_AUTHOR_NAME',
  'GIT_AUTHOR_EMAIL',
  'GIT_COMMITTER_NAME',
  'GIT_COMMITTER_EMAIL'
] as const

function callerProvidesGitIdentityEnv(env: NodeJS.ProcessEnv | undefined): boolean {
  return GIT_IDENTITY_ENV_KEYS.some((key) => env?.[key] !== undefined)
}

const PINNED_GH_CREDENTIAL_HELPER =
  '!f() { if [ "$1" = get ]; then printf \'username=x-access-token\\npassword=%s\\n\' "$ORCA_PINNED_GH_TOKEN"; fi; }; f'
// `quit` stops git before it asks a later helper or prompts, so no other login can answer.
const UNAVAILABLE_GH_CREDENTIAL_HELPER =
  '!f() { if [ "$1" = get ]; then printf \'The GitHub account selected for this project (%s) is unavailable. Sign in to it again or choose another account in the project settings.\\n\' "$ORCA_PINNED_GH_ACCOUNT" >&2; echo quit=1; fi; }; f'

export type ResolvedGitAccount = {
  credential: GitAccountCredential | null
  identity: GitAccountCommitIdentity | null
}

const NO_GIT_ACCOUNT: ResolvedGitAccount = { credential: null, identity: null }

/** Synchronous when no lookup applies, so ordinary git calls reach admission without an extra tick. */
export function resolveGitAccountForCommand(
  args: readonly string[],
  cwd: string | undefined,
  callerEnv: NodeJS.ProcessEnv | undefined
): ResolvedGitAccount | Promise<ResolvedGitAccount> {
  const credentialResolver =
    gitAccountCredentialResolver && gitNetworkSubcommand(args) ? gitAccountCredentialResolver : null
  const identityResolver =
    gitAccountIdentityResolver &&
    gitCommitIdentitySubcommand(args) &&
    !callerProvidesGitIdentityEnv(callerEnv)
      ? gitAccountIdentityResolver
      : null
  if (!credentialResolver && !identityResolver) {
    return NO_GIT_ACCOUNT
  }
  return (async () => ({
    credential: credentialResolver ? await credentialResolver(cwd) : null,
    identity: identityResolver ? await identityResolver(cwd) : null
  }))()
}

/** Adds the account to a git child's environment, expanding a recipe only when there is one to add. */
export function withGitAccountEnv<
  T extends { env?: NodeJS.ProcessEnv; gitEnvRecipe?: GitEnvRecipe }
>(policy: T, account: ResolvedGitAccount): T {
  if (!account.credential && !account.identity) {
    return policy
  }
  const env =
    policy.env ?? (policy.gitEnvRecipe ? applyGitEnvRecipe(policy.gitEnvRecipe) : process.env)
  return { ...policy, env: applyGitAccountEnv(env, account), gitEnvRecipe: undefined }
}

function applyGitAccountEnv(
  env: NodeJS.ProcessEnv,
  account: ResolvedGitAccount
): NodeJS.ProcessEnv {
  let next = env
  if (account.credential) {
    const { token, host, account: name } = account.credential
    const urlKey = `credential.https://${host}`
    // Token stays in the environment; it is never copied into argv or a Git config value.
    const helperEnv =
      token === null
        ? { ORCA_PINNED_GH_ACCOUNT: `${name}@${host}` }
        : { ORCA_PINNED_GH_TOKEN: token }
    next = appendGitConfigEnv({ ...next, ...helperEnv }, [
      [`${urlKey}.helper`, ''],
      [
        `${urlKey}.helper`,
        token === null ? UNAVAILABLE_GH_CREDENTIAL_HELPER : PINNED_GH_CREDENTIAL_HELPER
      ]
    ])
    if (process.platform === 'win32') {
      addWslEnvKeys(next, [
        ...Object.keys(helperEnv),
        ...Object.keys(next).filter(isGitConfigEnvKey)
      ])
    }
  }
  if (account.identity) {
    next = {
      ...next,
      GIT_AUTHOR_NAME: account.identity.name,
      GIT_AUTHOR_EMAIL: account.identity.email,
      GIT_COMMITTER_NAME: account.identity.name,
      GIT_COMMITTER_EMAIL: account.identity.email
    }
    if (process.platform === 'win32') {
      addWslEnvKeys(next, GIT_IDENTITY_ENV_KEYS)
    }
  }
  return next
}

function isGitAuthFailure(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    return false
  }
  const { message, stderr } = error as { message?: unknown; stderr?: unknown }
  const text = `${typeof message === 'string' ? message : ''}\n${typeof stderr === 'string' ? stderr : ''}`
  return /Authentication failed|could not read Username|invalid credentials|HTTP 401/i.test(text)
}

export function invalidateGitAccountOnAuthFailure(
  error: unknown,
  account: ResolvedGitAccount
): void {
  if (account.credential?.token && isGitAuthFailure(error)) {
    gitAccountTokenInvalidator?.(account.credential.ref)
  }
}

export type GhAccountInjectionOptions = {
  cwd?: string
  /** Stored-token account a repo-scoped caller already resolved; overrides the cwd lookup. */
  patAccountRef?: string
  skipAccountEnv?: boolean
  env?: NodeJS.ProcessEnv
}

function ghAccountInjectionAllowed(
  args: readonly string[],
  options: GhAccountInjectionOptions
): boolean {
  return (
    !options.skipAccountEnv &&
    args[0] !== 'auth' &&
    options.env?.GH_TOKEN === undefined &&
    options.env?.GITHUB_TOKEN === undefined
  )
}

/** Returns null synchronously when no lookup applies, so unbound gh calls still spawn without a tick. */
export function resolveGhAccountForCommand(
  args: readonly string[],
  options: GhAccountInjectionOptions
): Promise<GhAccountToken | null> | null {
  if (!ghAccountResolvers || !ghAccountInjectionAllowed(args, options)) {
    return null
  }
  return options.patAccountRef
    ? ghAccountResolvers.tokenForRef(options.patAccountRef)
    : ghAccountResolvers.tokenForCwd(options.cwd)
}

type PinnedGhAccountOptions = Pick<GhAccountInjectionOptions, 'skipAccountEnv'> & {
  host?: string
  ghAccount?: GhAccountBinding
}

/** A gh login routes through the bound-account path (host-pinned, fail-closed) instead of token injection. */
export function applyPinnedGhAccountBinding<
  T extends GhAccountInjectionOptions & { host?: string; ghAccount?: GhAccountBinding }
>(args: readonly string[], options: T): T & PinnedGhAccountOptions {
  let next: T & PinnedGhAccountOptions = options
  if (ghAccountInjectionAllowed(args, options) && !options.patAccountRef) {
    const binding = options.ghAccount ?? ghAccountResolvers?.bindingForCwd(options.cwd)
    if (binding) {
      next = { ...options, ghAccount: binding, skipAccountEnv: true }
    }
  }
  // Bound calls may omit host; pin it before selecting token variables or qualifying argv.
  if (next.ghAccount && !next.host?.trim() && args[0] !== 'auth') {
    next = { ...next, host: next.ghAccount.host.trim().toLowerCase() }
  }
  return next
}

export function applyGhAccountEnv(
  env: NodeJS.ProcessEnv,
  account: GhAccountToken | null
): NodeJS.ProcessEnv {
  if (!account) {
    return env
  }
  const tokenVar = ghTokenEnvVarForHost(account.host)
  const next = { ...env, [tokenVar]: account.token }
  addWslEnvKeys(next, [tokenVar])
  return next
}

/** Re-reads a token GitHub refused. Null when the account has no different token to try. */
export async function refreshGhAccountAfterAuthFailure(
  account: GhAccountToken
): Promise<GhAccountToken | null> {
  ghAccountResolvers?.invalidate(account.ref)
  const refreshed = await ghAccountResolvers?.tokenForRef(account.ref).catch(() => null)
  return refreshed && refreshed.token !== account.token ? refreshed : null
}
