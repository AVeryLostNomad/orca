import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import type { PathHolder } from '@orca/windows-security'
import { getAppEnvironment, hasAppEnvironment } from '../../shared/app-lifecycle/app-environment'
import { loadWindowsSecurityAsync } from '../../shared/secure-storage/windows-security-addon'
import { readDaemonPidRecordAsync } from '../daemon/endpoint/identity/daemon-endpoint-incarnation'
import {
  daemonRuntimeDirFor,
  relayRuntimeDirFor
} from '../daemon/endpoint/publication/daemon-runtime-dir'
import { processIsGone } from '../git/command-runner/process-capture/windows-pid-signal-admission'
import { admitSelfInitiatedTreeKill } from '../pty/process-retirement/own-chromium-tree-kill-guard'
import { readWindowsProcessCreationTime, windowsProcessTreeAddon } from './windows-process-table'

const EXIT_WAIT_MS = 2_000
const EXIT_POLL_MS = 25
// The desktop shell opens folders with delete sharing, so in-place deletion works around it.
const DESKTOP_SHELL_IMAGE = 'explorer.exe'

/**
 * Ends every process using a file or folder at or below `root`, or running from inside it, and waits
 * for them to exit. Spares Orca, its terminal daemons (they host every workspace's terminals) and
 * Explorer. Never throws: the caller's next delete attempt is the verdict.
 */
export async function endWindowsPathHolders(root: string): Promise<void> {
  if (process.platform !== 'win32') {
    return
  }
  try {
    const security = await loadWindowsSecurityAsync()
    if ('error' in security) {
      throw new Error(security.error)
    }
    const holders = await security.addon.findPathHoldersAsync(root)
    if (holders.length === 0) {
      return
    }
    const daemonPids = await readTerminalDaemonPids()
    const ended = holders.filter(
      (holder) =>
        !daemonPids.has(holder.pid) &&
        holder.name.toLowerCase() !== DESKTOP_SHELL_IMAGE &&
        endProcess(holder.pid)
    )
    console.warn(
      `[worktrees] ended ${describe(ended)} to delete ${root}; still in use by ${describe(
        holders.filter((holder) => !ended.includes(holder))
      )}`
    )
    await waitForExit(ended)
  } catch (error) {
    console.warn(`[worktrees] could not end the programs using ${root}`, error)
  }
}

const describe = (holders: readonly PathHolder[]): string =>
  holders.map(({ name, pid }) => `${name} (pid ${pid})`).join(', ') || 'nothing'

function endProcess(pid: number): boolean {
  // Read before admission so the kill below cannot reach a later holder of a recycled pid.
  const born = readWindowsProcessCreationTime(pid)
  if (
    !admitSelfInitiatedTreeKill({
      pid,
      site: 'worktree-removal-holder',
      scope: 'win-taskkill-tree'
    })
  ) {
    return false
  }
  const terminate = windowsProcessTreeAddon()?.terminateProcessByIdentity
  if (terminate && born !== null) {
    return terminate(pid, born)
  }
  try {
    return process.kill(pid)
  } catch {
    return false
  }
}

async function waitForExit(holders: readonly PathHolder[]): Promise<void> {
  const deadline = Date.now() + EXIT_WAIT_MS
  while (holders.some(({ pid }) => !processIsGone(pid)) && Date.now() < deadline) {
    await delay(EXIT_POLL_MS)
  }
}

async function readTerminalDaemonPids(): Promise<ReadonlySet<number>> {
  if (!hasAppEnvironment()) {
    return new Set()
  }
  const runtimeDir = daemonRuntimeDirFor(getAppEnvironment().getPath('userData'))
  const records = await Promise.all(
    [runtimeDir, relayRuntimeDirFor(runtimeDir)].map(async (dir) => {
      const names = await readdir(dir).catch((): string[] => [])
      return Promise.all(
        names
          .filter((name) => name.endsWith('.pid'))
          .map((name) => readDaemonPidRecordAsync(join(dir, name)))
      )
    })
  )
  return new Set(records.flat().flatMap((record) => (record ? [record.pid] : [])))
}
