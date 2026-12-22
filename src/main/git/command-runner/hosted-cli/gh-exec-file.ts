import {
  classifyGhRateLimitBucket,
  isGhPrimaryRateLimitStderr,
  isGhLocalOnlyCommand,
  isGhRateLimitProbe,
  notifyGhPrimaryRateLimit
} from './gh-rate-limit-breaker'
import { assertGhRateLimitScopeAvailable, ghRateLimitScope } from './gh-rate-limit-scope'
import { extractExecError, parseRetryAfterMs } from '../process-capture/exec-error'
import { resolveCommandAsync, type ResolvedCommand } from '../host-routing/wsl-command-resolution'
import { resolveDefaultWslCliFallback } from './default-wsl-cli-fallback'
import {
  canFallBackToHostGitHubCli,
  isHostCommandMissing,
  resolveHostGitHubCli
} from './github-cli-host-fallback'
import { execFileCaptureToTermination } from '../process-capture/exec-file-capture'
import { withWslCliDistroSlot } from './wsl-cli-distro-gate'
import { withConfiguredProxyEnv } from '../../../network/configured-proxy-child-env'
import { logHostedCliDeadlineKill } from './hosted-cli-deadline-log'
import type { GitExecOptions } from '../git-exec-options'
import { argsLookIdempotent } from './gh-idempotency'
import { GhExecutableAbsenceBatch } from './gh-executable-absence-batch'
import { applyGhHostToArgs } from './gh-host-args'
import { isGhBoundAccountError, resolveBoundGhExecEnv } from './gh-bound-account-env'
import {
  assertGhCallActive,
  createGhLogicalLifetime,
  type GhCaptureLifetimeHooks
} from './gh-capture-lifetime'
import {
  defaultGhExecTimeoutMs,
  isTransientGhError,
  sleep,
  GH_RETRY_AFTER_MAX_MS,
  GH_RETRY_DELAYS_MS
} from './gh-retry-policy'
import {
  applyGhAccountEnv,
  applyPinnedGhAccountBinding,
  refreshGhAccountAfterAuthFailure,
  resolveGhAccountForCommand
} from '../github-account-env'

// cwd is optional; wslDistro routes global calls when Windows has no host gh binary.
// Retry only idempotent calls: a failed response can follow a completed write.
export type GhExecOptions = Omit<GitExecOptions, 'cwd' | 'stdin'> & {
  stdin?: string | Uint8Array
  cwd?: string
  wslDistro?: string
  idempotent?: boolean
  // Pin API/repo shorthand to its host, including GHES, and scope rate-limit state there.
  host?: string
  /** Per-project account binding; the runner resolves and injects a child-only token. */
  ghAccount?: { host: string; user: string }
  /** Stored-token account a repo-scoped caller resolved; it has no gh login to bind. */
  patAccountRef?: string
  /** Bypass selected-account injection for gh auth and credential probes. */
  skipAccountEnv?: boolean
}

function nonInteractiveGhEnv(env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  return {
    ...env,
    GH_PROMPT_DISABLED: '1',
    GH_NO_UPDATE_NOTIFIER: '1',
    GH_NO_EXTENSION_UPDATE_NOTIFIER: '1',
    GH_SPINNER_DISABLED: '1',
    GH_PAGER: '',
    NO_COLOR: '1',
    CLICOLOR_FORCE: '0',
    GH_FORCE_TTY: '',
    GH_DEBUG: '',
    // Why: gh 2.91-2.92 detach `gh send-telemetry` without a console, so its tzutil child flashes a window on Windows.
    GH_TELEMETRY: env.GH_TELEMETRY ?? 'false'
  }
}

/** Execute gh with bounded retries for transient failures on idempotent calls. */
export async function ghExecFileAsync(
  args: string[],
  options: GhExecOptions = {},
  lifetimeHooks?: GhCaptureLifetimeHooks
): Promise<{ stdout: string; stderr: string }> {
  const { stdout, stderr } = await ghExecFileWithScopeAsync(args, options, lifetimeHooks)
  return { stdout, stderr }
}

/** Includes the successful runtime's breaker scope after any host/WSL fallback. */
export async function ghExecFileWithScopeAsync(
  args: string[],
  options: GhExecOptions = {},
  lifetimeHooks?: GhCaptureLifetimeHooks
): Promise<{ stdout: string; stderr: string; rateLimitScope: string }> {
  // Why: retry safety must reflect the original call even when fallbacks replace the resolved command.
  const idempotent = options.idempotent ?? argsLookIdempotent(args)
  options = applyPinnedGhAccountBinding(args, options)
  args = applyGhHostToArgs(args, options.host)
  let resolved = await resolveCommandAsync('gh', args, options.cwd, options.wslDistro, {
    env: options.env
  })
  // Skip blocked API buckets; exempt reset probes and local token reads, and isolate host/runtime quotas.
  const rateLimitBucket = classifyGhRateLimitBucket(args)
  const rateLimitExempt = isGhRateLimitProbe(args) || isGhLocalOnlyCommand(args)
  let boundEnv: NodeJS.ProcessEnv | undefined = options.env
  let boundEnvResolvedKey: string | null = null
  const boundEnvKeyFor = (command: ResolvedCommand): string =>
    command.wsl ? `wsl:${command.wsl.distro}` : 'native'
  // Preserve synchronous spawning for unbound calls so immediate aborts still have a child to kill.
  const ensureBoundEnv = (hooks?: GhCaptureLifetimeHooks): Promise<void> | null => {
    const key = boundEnvKeyFor(resolved)
    if (boundEnvResolvedKey === key) {
      return null
    }
    if (!options.ghAccount || args[0] === 'auth' || account) {
      boundEnv = options.env
      boundEnvResolvedKey = key
      return null
    }
    return resolveBoundGhExecEnv(options, resolved, args, hooks).then((env) => {
      boundEnv = env
      boundEnvResolvedKey = key
    })
  }
  const timeoutMs = options.timeout ?? defaultGhExecTimeoutMs(options.env)
  // Null for gh logins, which the bound-account path above covers; set for stored-token accounts.
  const pendingAccount = resolveGhAccountForCommand(args, options)
  let account = pendingAccount ? await pendingAccount : null
  const assertScopeAvailable = (): void =>
    assertGhRateLimitScopeAvailable(
      args,
      options,
      resolved,
      rateLimitBucket,
      rateLimitExempt,
      account?.ref ?? null
    )
  assertScopeAvailable()
  const currentRateLimitScope = (): string =>
    ghRateLimitScope(args, options, resolved, account?.ref)
  let lastError: unknown
  let attemptedHostFallback = false
  let attemptedDefaultWslFallback = false
  let attemptedAccountTokenRefresh = false
  // A missing WSL gh can fail during token resolution; fall back and resolve credentials on the new host.
  const tryHostFallbackAfterBoundResolveFailure = (error: unknown): boolean => {
    if (attemptedHostFallback) {
      return false
    }
    const { stderr } = extractExecError(error)
    if (!canFallBackToHostGitHubCli('gh', args, resolved, stderr)) {
      return false
    }
    resolved = resolveHostGitHubCli('gh', args)
    attemptedHostFallback = true
    boundEnvResolvedKey = null
    assertScopeAvailable()
    return true
  }
  for (let attempt = 0; attempt <= GH_RETRY_DELAYS_MS.length; attempt++) {
    const lifetime = lifetimeHooks ? createGhLogicalLifetime(lifetimeHooks) : null
    if (lifetime) {
      lifetimeHooks?.onTerminationPending(lifetime.terminated)
    }
    try {
      if (lifetime) {
        assertGhCallActive(options.signal)
      }
      const boundEnvReady = ensureBoundEnv(lifetime?.hooks)
      if (boundEnvReady) {
        await boundEnvReady
        // Why: the breaker may have tripped while the token resolved.
        assertScopeAvailable()
      }
      if (lifetime) {
        await lifetime.waitPending(options.signal)
      }
      const availability = GhExecutableAbsenceBatch.assertAvailable(
        resolved,
        boundEnv ?? options.env ?? process.env
      )
      if (availability) {
        await availability
      }
      const command = resolved
      const { stdout, stderr } = await withWslCliDistroSlot(
        command,
        { signal: options.signal, timeoutMs, urgent: !idempotent },
        (remainingMs) =>
          // gh may be a shim chain; terminate the whole tree so descendants cannot outlive the deadline.
          execFileCaptureToTermination(
            command.binary,
            command.args,
            {
              cwd: command.cwd,
              encoding: (options.encoding ?? 'utf-8') as BufferEncoding,
              maxBuffer: options.maxBuffer,
              timeout: remainingMs,
              // WSLENV is not extended, so wsl.exe-routed gh keeps the distro's proxy like WSL terminals.
              env: applyGhAccountEnv(
                nonInteractiveGhEnv(withConfiguredProxyEnv(boundEnv ?? options.env)),
                account
              ),
              signal: options.signal,
              stdin: options.stdin,
              // gh holds no mutation fence, so a lost worker ends its lifetime as a termination does.
              onChildTerminated: lifetime?.capture(),
              workerLossEndsLifetime: true,
              onDeadlineKill: () => logHostedCliDeadlineKill('gh', command.binary, args, timeoutMs)
            },
            command.termination
          )
      )
      if (lifetime) {
        await lifetime.waitPending(options.signal)
      }
      GhExecutableAbsenceBatch.recordSuccess(resolved, boundEnv ?? options.env ?? process.env)
      return {
        // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: Capture decodes stdout with the requested string encoding above.
        stdout: stdout as string,
        // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: Capture decodes stderr with the requested string encoding above.
        stderr: stderr as string,
        rateLimitScope: currentRateLimitScope()
      }
    } catch (err) {
      if (lifetime) {
        try {
          await lifetime.waitPending(options.signal)
        } catch (waitError) {
          if (!options.signal?.aborted) {
            throw err
          }
          if (
            waitError instanceof Error &&
            err &&
            typeof err === 'object' &&
            'outputTruncated' in err &&
            typeof err.outputTruncated === 'boolean'
          ) {
            Object.assign(waitError, { outputTruncated: err.outputTruncated })
          }
          throw waitError
        }
      }
      lastError = err
      if (isGhBoundAccountError(err)) {
        if (tryHostFallbackAfterBoundResolveFailure(err)) {
          attempt = -1
          continue
        }
        throw err
      }
      const { stderr } = extractExecError(err)
      if (isGhPrimaryRateLimitStderr(stderr)) {
        notifyGhPrimaryRateLimit(rateLimitBucket, currentRateLimitScope())
      }
      if (
        account &&
        !attemptedAccountTokenRefresh &&
        /HTTP 401|not logged in|authentication required|bad credentials/i.test(stderr)
      ) {
        attemptedAccountTokenRefresh = true
        const refreshed = await refreshGhAccountAfterAuthFailure(account)
        if (refreshed) {
          account = refreshed
          attempt = -1
          continue
        }
      }
      if (
        process.platform === 'win32' &&
        !attemptedDefaultWslFallback &&
        resolved.wsl === null &&
        !options.cwd &&
        !options.wslDistro &&
        isHostCommandMissing(err, 'gh')
      ) {
        const wslResolved = await resolveDefaultWslCliFallback('gh', args)
        if (wslResolved) {
          // Global calls have no cwd to route WSL-only Windows installs.
          resolved = wslResolved
          attemptedDefaultWslFallback = true
          // Resolve the token again on the new execution host.
          boundEnvResolvedKey = null
          assertScopeAvailable()
          attempt = -1
          continue
        }
      }
      if (!attemptedHostFallback && canFallBackToHostGitHubCli('gh', args, resolved, stderr)) {
        resolved = resolveHostGitHubCli('gh', args)
        attemptedHostFallback = true
        // Resolve the token again on the new execution host.
        boundEnvResolvedKey = null
        assertScopeAvailable()
        attempt = -1
        continue
      }
      const isLastAttempt = attempt >= GH_RETRY_DELAYS_MS.length
      if (idempotent && !isLastAttempt && isTransientGhError(stderr)) {
        // Honor Retry-After, capped to keep IPC bounded.
        const retryAfterMs = parseRetryAfterMs(stderr)
        const delayMs =
          retryAfterMs !== null
            ? Math.min(retryAfterMs, GH_RETRY_AFTER_MAX_MS)
            : GH_RETRY_DELAYS_MS[attempt]
        await sleep(delayMs, options.signal)
        continue
      }
      await GhExecutableAbsenceBatch.recordMissing(
        resolved,
        boundEnv ?? options.env ?? process.env,
        err
      )
      throw err
    } finally {
      lifetime?.seal()
    }
  }
  throw lastError
}
