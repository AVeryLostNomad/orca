import { resolveWindowsPathExecutableAsync } from '@orca/process-host/windows-path-executable'
import { reportSlowGitPath } from '../../../diagnostics/slow-git-path-observer'

const SLOW_PATH_DIR_MS = 100

/** Resolves git off the main thread and reports PATH directories slow enough to delay every git call. */
export async function resolveTracedWindowsGitBinary(env?: NodeJS.ProcessEnv): Promise<string> {
  const slowDirectories: { directory: string; elapsedMs: number }[] = []
  let searchedDirectoryCount = 0
  const binary = await resolveWindowsPathExecutableAsync('git', env, undefined, undefined, {
    onDirectoryProbed: (directory, elapsedMs) => {
      searchedDirectoryCount += 1
      if (elapsedMs >= SLOW_PATH_DIR_MS) {
        slowDirectories.push({ directory, elapsedMs })
      }
    }
  })
  if (slowDirectories.length > 0) {
    reportSlowGitPath({ binary, searchedDirectoryCount, slowDirectories })
  }
  return binary
}
