import type { RuntimeClientTarget } from '../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import {
  installWindowVisibilityInterval,
  isWindowVisible
} from '@/lib/window-activity/window-visibility-interval'
import { WORKSPACE_PORT_SCAN_INTERVAL_MS } from '@/lib/workspace-ports/workspace-port-scan-requests'

/** Scans may invoke remote IPC/shells, so only this machine's keep running while the window is hidden
 *  (a cheap worker-thread netstat/lsof that tracks dev servers); the rest resume on return. */
export function installWorkspacePortScanInterval({
  targets,
  scan,
  runOnVisible
}: {
  targets: readonly RuntimeClientTarget[]
  /** Scans the named targets, or every target. */
  scan: (targets?: readonly RuntimeClientTarget[]) => void
  runOnVisible: () => void
}): () => void {
  const stopVisible = installWindowVisibilityInterval({
    run: () => scan(),
    runOnVisible,
    slowWhileUnfocused: true,
    intervalMs: WORKSPACE_PORT_SCAN_INTERVAL_MS
  })
  const localTargets = targets.filter((target) => target.kind === 'local')
  const hiddenInterval = setInterval(() => {
    if (localTargets.length > 0 && !isWindowVisible()) {
      scan(localTargets)
    }
  }, WORKSPACE_PORT_SCAN_INTERVAL_MS)
  return () => {
    stopVisible()
    clearInterval(hiddenInterval)
  }
}
