import React, { useCallback, useMemo, useState } from 'react'
import { AppWindow, Copy, ExternalLink, Globe, Square } from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useAppStore } from '@/store'
import { appStoreActions } from '@/store/actions'
import { useAppStoreFields, useAppStoreKey } from '@/store/use-app-store-keys'
import { getWorkspacePortsByWorktreeId } from '@/lib/workspace-ports/workspace-port-groups'
import { refreshWorkspacePortScanForTarget } from '@/lib/workspace-ports/workspace-port-scan-refresh'
import { useWorktreeRuntimeTarget } from '@/runtime/rpc/targets/use-worktree-runtime-target'
import { useTranslate } from '@/i18n/use-translate'
import type { WorkspacePort } from '../../../../shared/workspace/ports/workspace-ports'
import { useWorkspacePortActions } from './use-workspace-port-actions'

const EMPTY_PORTS: readonly WorkspacePort[] = []

// Terminal lineage also claims agent helpers (status servers, browser debug ports); only a printed URL marks those as dev servers.
function isLikelyDevServer(port: WorkspacePort): boolean {
  return port.kind !== 'workspace' || port.owner.confidence !== 'terminal' || !!port.advertisedUrl
}

const PILL_CLASS =
  // mr-2.5 plus the quick-command group's ml-1.5 leaves a clear 16px gap before the run button.
  'my-auto ml-1.5 mr-2.5 flex h-7 shrink-0 items-center gap-1 rounded-md px-1.5 text-[12px] font-medium text-muted-foreground hover:bg-accent/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent data-[state=open]:bg-accent data-[state=open]:text-foreground'

// SAFETY: React's CSSProperties lacks Electron's -webkit-app-region; the tab strip is a window drag region.
const NO_DRAG_STYLE = { WebkitAppRegion: 'no-drag' } as React.CSSProperties

/** Live dev servers this workspace's processes are listening on, with open/stop shortcuts. */
export function WorktreePortsToolbar({
  worktreeId
}: {
  worktreeId: string
}): React.JSX.Element | null {
  const visible = useAppStoreFields(
    ['activeView', 'activeWorktreeId'],
    (s) => s.activeView === 'terminal' && s.activeWorktreeId === worktreeId
  )
  const ports = useAppStoreKey(
    'workspacePortScan',
    (scan) => getWorkspacePortsByWorktreeId(scan?.result ?? null).get(worktreeId) ?? EMPTY_PORTS
  )
  const devServers = useMemo(() => ports.filter(isLikelyDevServer), [ports])
  if (!visible || devServers.length === 0) {
    return null
  }
  return <WorktreePortsToolbarView worktreeId={worktreeId} ports={devServers} />
}

export function WorktreePortsToolbarView({
  worktreeId,
  ports
}: {
  worktreeId: string
  ports: readonly WorkspacePort[]
}): React.JSX.Element {
  const t = useTranslate()
  const [open, setOpen] = useState(false)
  const runtimeTarget = useWorktreeRuntimeTarget(worktreeId)
  const replaceWorkspacePortScans = appStoreActions.replaceWorkspacePortScans
  const sorted = [...ports].sort((a, b) => a.port - b.port)
  const first = sorted[0]!
  const summary =
    sorted.length === 1
      ? `:${first.port}`
      : t('auto.components.ports.WorktreePortsToolbar.serverCount', '{{value0}} servers', {
          value0: sorted.length
        })

  const handleOpenChange = useCallback(
    (nextOpen: boolean) => {
      setOpen(nextOpen)
      if (nextOpen && runtimeTarget) {
        // Refresh on open so a server stopped since the last 30 s poll doesn't linger in the list.
        void refreshWorkspacePortScanForTarget({
          runtimeTarget,
          replaceWorkspacePortScans,
          getWorkspacePortScansByKey: () => useAppStore.getState().workspacePortScansByKey
        })
      }
    },
    [replaceWorkspacePortScans, runtimeTarget]
  )

  return (
    <div className="flex shrink-0 items-center" style={NO_DRAG_STYLE}>
      <DropdownMenu open={open} onOpenChange={handleOpenChange}>
        <Tooltip>
          <TooltipTrigger asChild>
            <DropdownMenuTrigger asChild>
              <button type="button" className={PILL_CLASS} data-testid="worktree-ports-toolbar">
                <span className="relative flex size-2 shrink-0">
                  <span className="absolute inline-flex size-full rounded-full bg-emerald-500/60 motion-safe:animate-ping" />
                  <span className="relative inline-flex size-2 rounded-full bg-emerald-500" />
                </span>
                <Globe className="size-3.5" />
                <span className="font-mono tabular-nums">{summary}</span>
              </button>
            </DropdownMenuTrigger>
          </TooltipTrigger>
          <TooltipContent side="bottom" sideOffset={6}>
            {t(
              'auto.components.ports.WorktreePortsToolbar.tooltip',
              'Web servers running in this workspace'
            )}
          </TooltipContent>
        </Tooltip>
        <DropdownMenuContent align="end" className="min-w-60">
          {sorted.map((port, index) => (
            <React.Fragment key={port.id}>
              {index > 0 ? <DropdownMenuSeparator /> : null}
              <PortMenuSection port={port} />
            </React.Fragment>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}

function PortMenuSection({ port }: { port: WorkspacePort }): React.JSX.Element {
  const t = useTranslate()
  const { open, copy, stop, canStop, address } = useWorkspacePortActions(port)
  const processLabel = port.processName ?? (port.pid ? `PID ${port.pid}` : null)
  return (
    <div role="group">
      <DropdownMenuLabel className="flex items-baseline gap-2 text-xs">
        <span className="font-mono tabular-nums text-foreground">{address}</span>
        {processLabel ? (
          <span className="truncate font-normal text-muted-foreground">{processLabel}</span>
        ) : null}
      </DropdownMenuLabel>
      <DropdownMenuItem onSelect={() => open('orca')}>
        <AppWindow className="size-3.5" />
        {t('auto.components.ports.WorktreePortsToolbar.openInOrca', 'Open in browser tab')}
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={() => open('system')}>
        <ExternalLink className="size-3.5" />
        {t('auto.components.ports.WorktreePortsToolbar.openInSystem', 'Open in system browser')}
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={copy}>
        <Copy className="size-3.5" />
        {t('auto.components.ports.WorktreePortsToolbar.copyAddress', 'Copy address')}
      </DropdownMenuItem>
      <DropdownMenuItem variant="destructive" disabled={!canStop} onSelect={stop}>
        <Square className="size-3.5" />
        {t('auto.components.ports.WorktreePortsToolbar.stop', 'Stop process')}
      </DropdownMenuItem>
    </div>
  )
}
