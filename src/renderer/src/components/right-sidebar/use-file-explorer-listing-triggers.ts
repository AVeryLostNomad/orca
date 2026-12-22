import { useEffect, useLayoutEffect, useRef } from 'react'
import { useAppStoreEntry, useAppStoreFields, useAppStoreKey } from '@/store/use-app-store-keys'
import { workspaceOwnerKeys } from '@/lib/workspace/ownership/worktree-runtime-owner-state'
import { runtimeEnvironmentIdOrLocalUnlessTwin } from '@/lib/workspace/ownership/worktree-runtime-owner'
import { takeRecentWorkspaceSwitchWake } from '@/lib/workspace/activation/workspace-switch-user-act'
import { subscribeRuntimeHostContactRegained } from '@/runtime/hosts/connections/runtime-host-contact-regained'
import { subscribeWslDistroRunning } from '@/runtime/hosts/wsl/wsl-distro-running-signal'
import { parseWslUncPath } from '../../../../shared/file-access/wsl-paths'
import { wslNotRunningRefusalDistro } from '../../../../shared/remote-runtime/wsl-hosts/wsl-distro-not-running-refusal'
import { selectDirsToAutoLoad, withScopeRootExpanded } from './file-explorer-loaded-listing'
import { toWorktreeRelativeDirSet } from './file-explorer-tree-relative-paths'
import { useFileExplorerConnectionState } from './use-file-explorer-connection-state'
import type { FileExplorerLoadDirsOptions } from './use-file-explorer-dir-loads'
import type { FileExplorerReadActOptions } from './use-file-explorer-listing-refresh'

type FileExplorerDirLoadState = {
  loadedDirs: ReadonlySet<string>
  failedDirs: ReadonlyMap<string, unknown>
  inFlightDirs: ReadonlyMap<string, unknown>
}

type UseFileExplorerListingTriggersParams = {
  enabled: boolean
  activeWorktreeId: string | null
  worktreePath: string | null
  /** Worktree-relative tree root ('' = whole worktree), loaded like an expanded folder. */
  scopePrefix: string
  /** New identity after every load; newly attached folders may unblock expanded children. */
  listingVersion: object
  /** The root's last read failed with this. */
  loadError: string | null
  refresh: (options?: FileExplorerReadActOptions) => Promise<void>
  loadDirs: (
    relativeDirs: readonly string[],
    options?: FileExplorerLoadDirsOptions
  ) => Promise<void>
  getDirLoadState: () => FileExplorerDirLoadState
  /** Failures for folders that are no longer expanded are forgotten, so re-expanding retries. */
  forgetFailedDirs: (relativeDirs: Iterable<string>) => void
}

/** When the explorer lists: a full wave on show/connect/settings change, and folders as they expand. */
export function useFileExplorerListingTriggers({
  enabled,
  activeWorktreeId,
  worktreePath,
  scopePrefix,
  listingVersion,
  loadError,
  refresh,
  loadDirs,
  getDirLoadState,
  forgetFailedDirs
}: UseFileExplorerListingTriggersParams): { connectionPending: boolean } {
  const getDirLoadStateRef = useRef(getDirLoadState)
  useLayoutEffect(() => {
    getDirLoadStateRef.current = getDirLoadState
  })
  const { connectionStatus, connectionPending } = useFileExplorerConnectionState(activeWorktreeId)
  const followSymlinks = useAppStoreKey(
    'settings',
    (settings) => settings?.followSymlinkedDirectories ?? false
  )

  useEffect(() => {
    if (!enabled || !activeWorktreeId || !worktreePath || connectionPending) {
      return
    }
    // Only the user's own switch here may start its stopped WSL distro, once per switch.
    void refresh(
      takeRecentWorkspaceSwitchWake(activeWorktreeId, 'explorer') ? { wakeWslDistro: true } : {}
    )
  }, [
    enabled,
    activeWorktreeId,
    worktreePath,
    connectionPending,
    connectionStatus,
    followSymlinks,
    refresh
  ])

  useRetryFailedRootOnHostReturn({ enabled, activeWorktreeId, worktreePath, loadError, refresh })

  // Why: the expansion sync persists clicks into the store, so expanded dirs are the load queue.
  const storedExpanded = useAppStoreEntry('expandedDirs', activeWorktreeId)
  // Only a folder expanded since the last run for this workspace is the user acting; a mount or a
  // switch re-running this with the same folders must not start a WSL distro.
  const seenExpandedRef = useRef<{ worktreePath: string | null; dirs: ReadonlySet<string> }>({
    worktreePath: null,
    dirs: new Set()
  })
  useEffect(() => {
    const { loadedDirs, failedDirs, inFlightDirs } = getDirLoadStateRef.current()
    if (!enabled || !worktreePath || !loadedDirs.has('')) {
      return
    }
    const expanded = withScopeRootExpanded(
      toWorktreeRelativeDirSet(storedExpanded ?? [], worktreePath),
      scopePrefix
    )
    const seen = seenExpandedRef.current
    seenExpandedRef.current = { worktreePath, dirs: expanded }
    forgetFailedDirs([...failedDirs.keys()].filter((dir) => !expanded.has(dir)))
    const wanted = selectDirsToAutoLoad(
      expanded,
      loadedDirs,
      (dir) => failedDirs.has(dir) || inFlightDirs.has(dir)
    )
    if (wanted.length > 0) {
      const userExpanded =
        seen.worktreePath === worktreePath && wanted.some((dir) => !seen.dirs.has(dir))
      void loadDirs(wanted, userExpanded ? { wakeWslDistro: true } : {})
    }
  }, [
    enabled,
    worktreePath,
    scopePrefix,
    storedExpanded,
    listingVersion,
    loadDirs,
    forgetFailedDirs
  ])

  return { connectionPending }
}

/** Relists a root that failed once its runtime host answers again or its WSL distro runs. */
function useRetryFailedRootOnHostReturn({
  enabled,
  activeWorktreeId,
  worktreePath,
  loadError,
  refresh
}: Pick<
  UseFileExplorerListingTriggersParams,
  'enabled' | 'activeWorktreeId' | 'worktreePath' | 'loadError' | 'refresh'
>): void {
  const runtimeEnvironmentId = useAppStoreFields(workspaceOwnerKeys, (state) =>
    runtimeEnvironmentIdOrLocalUnlessTwin(state, activeWorktreeId)
  )
  const failedRoot = enabled && loadError !== null ? worktreePath : null
  useEffect(() => {
    if (failedRoot === null) {
      return
    }
    const stopWsl = subscribeWslDistroRunning((distro) => {
      if (
        wslNotRunningRefusalDistro(loadError ?? '') === distro ||
        parseWslUncPath(failedRoot)?.distro.toLowerCase() === distro
      ) {
        void refresh()
      }
    })
    const stopContact = runtimeEnvironmentId
      ? subscribeRuntimeHostContactRegained(runtimeEnvironmentId, () => void refresh())
      : null
    return () => {
      stopWsl()
      stopContact?.()
    }
  }, [failedRoot, loadError, refresh, runtimeEnvironmentId])
}
