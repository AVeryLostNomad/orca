import { Copy } from 'lucide-react'
import { DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu'
import { useTranslate } from '@/i18n/use-translate'
import { WorktreeRowOpenInSubMenu } from '../open/WorktreeRowOpenInSubMenu'
import { WorkspaceSleepMenuItems } from '../sleep/WorkspaceSleepMenuItems'
import type { WorktreeContextMenuModel } from './use-worktree-context-menu-model'

/** Derived workspaces (Group Wide) have no record to edit: only path actions and Sleep. */
export function ReadOnlyWorkspaceMenuItems({
  model
}: {
  model: WorktreeContextMenuModel
}): React.JSX.Element {
  const t = useTranslate()
  const { worktree, repo, isDeleting, deletingContext, sleepableWorktrees } = model
  return (
    <>
      <WorktreeRowOpenInSubMenu
        worktree={worktree}
        connectionId={repo?.connectionId ?? null}
        disabled={isDeleting}
      />
      <DropdownMenuItem onSelect={model.handleCopyPath} disabled={isDeleting}>
        <Copy className="size-3.5" />
        {t('auto.components.sidebar.WorktreeContextMenu.3350101edb', 'Copy Path')}
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <WorkspaceSleepMenuItems
        isMultiContext={false}
        sleepLabel={model.sleepLabel}
        sleepDisabled={deletingContext || sleepableWorktrees.length === 0}
        descendantCount={0}
        subtreeSleepDisabled
        onSleep={model.handleCloseTerminals}
        onSleepSubtree={model.handleSleepSubtree}
      />
    </>
  )
}
