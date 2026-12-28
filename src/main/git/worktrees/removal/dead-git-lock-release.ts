import { rm, stat } from 'node:fs/promises'
import { resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { readGitCommandFailureText } from '../../../../shared/git/commands/git-command-failure-text'

const LOCK_FILE_PATTERN = /Unable to create '([^'\n]+\.lock)': File exists/i
// Git holds a ref lock for milliseconds; one this old was left by a killed Git and never clears itself.
const DEAD_LOCK_AGE_MS = 10_000
const LOCK_WAIT_MS = DEAD_LOCK_AGE_MS + 2_000
const LOCK_POLL_MS = 200

/** Runs a ref update, waiting out a live Git's lock and removing one a killed Git left behind. */
export async function withDeadGitLocksReleased<T>(
  run: () => Promise<T>,
  repoPath: string,
  options: { wslDistro?: string } = {}
): Promise<T> {
  const deadline = Date.now() + LOCK_WAIT_MS
  for (;;) {
    try {
      return await run()
    } catch (error) {
      const lockFile = LOCK_FILE_PATTERN.exec(readGitCommandFailureText(error))?.[1]
      if (!lockFile || Date.now() >= deadline) {
        throw error
      }
      // A distro's Git names a guest path that this process cannot address.
      if (!options.wslDistro && (await removeDeadLock(resolve(repoPath, lockFile)))) {
        continue
      }
      await delay(LOCK_POLL_MS)
    }
  }
}

async function removeDeadLock(lockPath: string): Promise<boolean> {
  try {
    if (Date.now() - (await stat(lockPath)).mtimeMs < DEAD_LOCK_AGE_MS) {
      return false
    }
    await rm(lockPath, { force: true })
    return true
  } catch {
    return false
  }
}
