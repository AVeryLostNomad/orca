import { PrioritySemaphore } from '../../../shared/concurrency/priority-semaphore'
import { ghExecFileAsync } from '../../git/command-runner/hosted-cli/gh-exec-file'

// gh slot holders await probes, so probes use their own limiter; probe holders acquire nothing else.
const probeLimiter = new PrioritySemaphore(2)
export const NATIVE_PROBE_PRIORITY = 0
export const SCOPE_PROBE_PRIORITY = 1

/** Reads GET /rate_limit through gh as the given host, runtime and account. */
export async function runRateLimitProbe(
  priority: number,
  options: {
    host: string
    wslDistro?: string
    ghAccount?: { host: string; user: string }
    patAccountRef?: string
  }
): Promise<string> {
  const releaseProbe = await probeLimiter.acquire(priority)
  try {
    const { stdout } = await ghExecFileAsync(['api', 'rate_limit'], {
      encoding: 'utf-8',
      ...options
    })
    return stdout
  } finally {
    releaseProbe()
  }
}
