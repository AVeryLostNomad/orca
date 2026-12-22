import { runProcess } from '@orca/process-host'
import { windowsSystem32Binary } from '@orca/process-host/windows-system-binary'
import { admitSelfInitiatedTreeKill } from '../pty/process-retirement/own-chromium-tree-kill-guard'
import {
  readWindowsProcessTableFresh,
  type WindowsProcessRow
} from '../windows/windows-process-table'

const TASKKILL_TIMEOUT_MS = 5_000

function normalizeWindowsPath(value: string): string {
  return value.replace(/\//g, '\\').replace(/\\+$/, '').toLowerCase()
}

/** True when `command` names `dirPath` itself or something inside it (not a sibling like `dir-10`). */
function commandReferencesPath(command: string, normalizedDir: string): boolean {
  const haystack = command.replace(/\//g, '\\').toLowerCase()
  let index = haystack.indexOf(normalizedDir)
  while (index !== -1) {
    const next = haystack[index + normalizedDir.length]
    if (next === undefined || next === '\\' || next === '"' || next === "'" || next === ' ') {
      return true
    }
    index = haystack.indexOf(normalizedDir, index + 1)
  }
  return false
}

/**
 * Roots of the process trees whose command line points inside `dirPath`. Children of another match
 * are dropped so each tree is killed once. Windows exposes no cwd for other processes, so a command
 * line is the only evidence; the wrappers above a match (npm, cmd, bash) exit once it dies.
 */
export function findProcessRootsUsingPath(
  rows: readonly WindowsProcessRow[],
  dirPath: string,
  selfPid: number = process.pid
): WindowsProcessRow[] {
  const normalizedDir = normalizeWindowsPath(dirPath)
  if (!normalizedDir) {
    return []
  }
  const matches = rows.filter(
    (row) => row.pid !== selfPid && row.pid > 4 && commandReferencesPath(row.command, normalizedDir)
  )
  const matchedPids = new Set(matches.map((row) => row.pid))
  return matches.filter((row) => !matchedPids.has(row.ppid))
}

/**
 * Why: a dev server started from a prototype terminal (e.g. `npm run dev` → vite → esbuild) can
 * outlive its shell, and Windows refuses to rename a directory those processes hold open.
 * Returns the names of the processes that were stopped.
 */
export async function stopProcessesUsingPath(dirPath: string): Promise<string[]> {
  if (process.platform !== 'win32') {
    return []
  }
  let rows: WindowsProcessRow[]
  try {
    rows = await readWindowsProcessTableFresh()
  } catch {
    return []
  }
  const stopped: string[] = []
  for (const root of findProcessRootsUsingPath(rows, dirPath)) {
    if (
      !admitSelfInitiatedTreeKill({
        pid: root.pid,
        site: 'prototype-promotion-release',
        scope: 'win-taskkill-tree'
      })
    ) {
      continue
    }
    try {
      const result = await runProcess({
        program: windowsSystem32Binary('taskkill.exe'),
        args: ['/pid', String(root.pid), '/t', '/f'],
        timeoutMs: TASKKILL_TIMEOUT_MS
      })
      if (result.code === 0) {
        stopped.push(root.name)
      }
    } catch {
      // Best effort: the move retry reports the lock if this did not release it.
    }
  }
  return stopped
}
