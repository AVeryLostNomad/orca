import React, { useCallback, useState } from 'react'
import { FlaskConical, GitBranchPlus, Plus } from 'lucide-react'
import { useAppStore } from '@/store'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuShortcut,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useOptionalShortcutLabel } from '@/lib/keyboard/useShortcutLabel'
import { useTranslate } from '@/i18n/use-translate'
import { isPairedWebClientWindow } from '@/app-shell/chrome/desktop-window-chrome'
import { defaultCreationHost } from '@/runtime/hosts/selection/default-creation-host'
import { openWorkspaceCreationComposerWithTourHandoff } from '../contextual-tours/workspace-creation-tour-handoff'
import { createPrototypeAndOpen } from './prototype-actions'

function isWorkspaceCreationTourHandoffPending(): boolean {
  const state = useAppStore.getState()
  return (
    state.activeContextualTourId === 'workspace-agent-sessions' &&
    state.activeContextualTourStepIndex === 1
  )
}

export function SidebarNewWorkspaceMenu({
  preserveWorkspaceBoardOpen = false
}: {
  preserveWorkspaceBoardOpen?: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const [open, setOpen] = useState(false)
  const newWorktreeShortcutLabel = useOptionalShortcutLabel('workspace.create')
  // Why: prototypes are provisioned on this machine's disk, so hide them when new projects default to a remote runtime.
  const canCreatePrototype = useAppStoreKey(
    'settings',
    (settings) => !isPairedWebClientWindow() && defaultCreationHost(settings).kind === 'local'
  )

  const handleOpenChange = useCallback((next: boolean) => {
    // Why: the parallel-work tour highlights this control and expects a click to open the composer directly.
    if (next && isWorkspaceCreationTourHandoffPending()) {
      openWorkspaceCreationComposerWithTourHandoff()
      return
    }
    setOpen(next)
  }, [])

  const label = t('auto.components.sidebar.SidebarHeader.92154beb7e', 'New workspace')

  return (
    <DropdownMenu modal={false} open={open} onOpenChange={handleOpenChange}>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost-muted"
              size="icon-xs"
              type="button"
              aria-label={label}
              data-workspace-board-preserve-open={preserveWorkspaceBoardOpen ? '' : undefined}
              data-contextual-tour-target="workspace-create-control"
            >
              <Plus className="size-3.5" strokeWidth={2.25} />
            </Button>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent side="bottom" sideOffset={6}>
          {label}
        </TooltipContent>
      </Tooltip>
      <DropdownMenuContent side="bottom" align="end" sideOffset={6} className="min-w-48">
        <DropdownMenuItem onSelect={openWorkspaceCreationComposerWithTourHandoff}>
          <GitBranchPlus className="size-3.5" />
          {t('auto.components.sidebar.SidebarHeader.newWorktree', 'New Worktree')}
          {newWorktreeShortcutLabel ? (
            <DropdownMenuShortcut>{newWorktreeShortcutLabel}</DropdownMenuShortcut>
          ) : null}
        </DropdownMenuItem>
        {canCreatePrototype ? (
          <DropdownMenuItem onSelect={() => void createPrototypeAndOpen()}>
            <FlaskConical className="size-3.5" />
            {t('auto.components.sidebar.SidebarHeader.newPrototype', 'New Prototype')}
          </DropdownMenuItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
