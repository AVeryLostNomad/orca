import type { ResolvedCommand } from '../host-routing/wsl-command-resolution'
import type { GhExecOptions } from './gh-exec-file'
import { explicitGhHostname, explicitGhRepoHostname } from './gh-host-args'
import {
  createGhRateLimitBlockedError,
  getGhRateLimitBlockedUntilMs,
  ghRateLimitScopeKey,
  type GhRateLimitBucket
} from './gh-rate-limit-breaker'

export function ghRateLimitScope(
  args: readonly string[],
  options: GhExecOptions,
  resolved: ResolvedCommand,
  accountRef: string | null = null
): string {
  const runtime = resolved.wsl ? `wsl:${resolved.wsl.distro.toLowerCase()}` : 'native'
  // Explicit argv hosts determine the actual request and therefore its breaker scope.
  const host =
    explicitGhHostname(args) ??
    options.host ??
    explicitGhRepoHostname(args) ??
    options.env?.GH_HOST ??
    process.env.GH_HOST ??
    'github.com'
  const accountUser = args[0] === 'auth' ? undefined : (accountRef ?? options.ghAccount?.user)
  return ghRateLimitScopeKey(runtime, host, accountUser)
}

export function assertGhRateLimitScopeAvailable(
  args: readonly string[],
  options: GhExecOptions,
  resolved: ResolvedCommand,
  bucket: GhRateLimitBucket,
  exemptProbe: boolean,
  accountRef: string | null
): void {
  if (exemptProbe) {
    return
  }
  const blockedUntilMs = getGhRateLimitBlockedUntilMs(
    bucket,
    Date.now(),
    ghRateLimitScope(args, options, resolved, accountRef)
  )
  if (blockedUntilMs !== null) {
    throw createGhRateLimitBlockedError(bucket, blockedUntilMs)
  }
}
