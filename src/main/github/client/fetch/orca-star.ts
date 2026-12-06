import { ghExecFileAsync, acquire, release } from '../../gh-utils'
export const ORCA_REPO = 'stablyai/orca'

// Bound optional star prompts more tightly than user work; failures can fall back to the browser.
const STAR_GH_TIMEOUT_MS = 15_000

// Why: Settings > General asks on every open; a starred answer rarely changes, an unstarred one may after a browser star.
const NOT_STARRED_CACHE_MS = 10 * 60_000

let inFlightStarCheck: Promise<boolean | null> | null = null
let cachedStarState: { starred: boolean; at: number } | null = null

function readCachedStarState(): boolean | null {
  if (!cachedStarState) {
    return null
  }
  if (!cachedStarState.starred && Date.now() - cachedStarState.at > NOT_STARRED_CACHE_MS) {
    cachedStarState = null
    return null
  }
  return cachedStarState.starred
}

/** null means the star state could not be determined. */
export function checkOrcaStarred(): Promise<boolean | null> {
  const cached = readCachedStarState()
  if (cached !== null) {
    return Promise.resolve(cached)
  }
  // Independent UI callers share one probe so optional star prompts cannot exhaust GitHub admission.
  inFlightStarCheck ??= runOrcaStarredCheck()
    .then((result) => {
      if (result !== null) {
        cachedStarState = { starred: result, at: Date.now() }
      }
      return result
    })
    .finally(() => {
      inFlightStarCheck = null
    })
  return inFlightStarCheck
}

/** @internal Drop any coalesced check so suites cannot inherit one another's. */
export function __resetOrcaStarCheckForTests(): void {
  inFlightStarCheck = null
  cachedStarState = null
}

async function runOrcaStarredCheck(): Promise<boolean | null> {
  await acquire()
  try {
    const { stdout, stderr } = await ghExecFileAsync(
      ['api', '--include', `user/starred/${ORCA_REPO}`],
      { encoding: 'utf-8', timeout: STAR_GH_TIMEOUT_MS }
    )
    const response = `${stdout ?? ''}\n${stderr ?? ''}`
    if (/HTTP\/\S+\s+(?:200|204)\b/.test(response)) {
      return true
    }
    return null
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    // Only a confirmed 404 establishes that the user has not starred.
    if (message.includes('HTTP 404')) {
      return false
    }
    return null
  } finally {
    release()
  }
}

export async function starOrca(): Promise<boolean> {
  await acquire()
  try {
    await ghExecFileAsync(['api', '-X', 'PUT', `user/starred/${ORCA_REPO}`], {
      encoding: 'utf-8',
      timeout: STAR_GH_TIMEOUT_MS
    })
    cachedStarState = { starred: true, at: Date.now() }
    return true
  } catch {
    return false
  } finally {
    release()
  }
}
