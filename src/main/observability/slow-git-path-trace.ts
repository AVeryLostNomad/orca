import type { SlowGitPathSearch } from '../diagnostics/slow-git-path-observer'
import { startSpan } from './tracer'

const MAX_REPORTED_SLOW_DIRS = 5

export function recordSlowGitPath(search: SlowGitPathSearch): void {
  startSpan('git.binary_resolution', {
    attributes: {
      'git.binary': search.binary,
      'path.dirs_searched': search.searchedDirectoryCount,
      'path.slow_dirs': [...search.slowDirectories]
        .sort((a, b) => b.elapsedMs - a.elapsedMs)
        .slice(0, MAX_REPORTED_SLOW_DIRS)
        .map((entry) => `${Math.round(entry.elapsedMs)}ms ${entry.directory}`)
        .join('; ')
    }
  }).end()
}
