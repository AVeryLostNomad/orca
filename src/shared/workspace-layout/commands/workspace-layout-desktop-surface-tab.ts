// Main records desktop-only tabs (embedded VS Code, Data Studio, notes) under the window's ids; the content stays in the window.

import { applied, type Applied } from './workspace-layout-command-steps'
import type { CommandOf, LayoutContext } from '../workspace-layout-command-types'
import type { LayoutTab, WorkspaceLayoutModel } from '../workspace-layout-model'
import { drawnTabOpen, withSendersGroup } from './workspace-layout-content-commands'
import { withWorkspace } from './workspace-layout-removal'
import { placeContentTab } from './workspace-layout-tab-commands'

export function openDesktopSurfaceTab(
  model: WorkspaceLayoutModel,
  command: CommandOf<'openDesktopSurfaceTab'>,
  context: LayoutContext
): Applied {
  const key = command.workspace
  const sameContent = (tab: LayoutTab): boolean =>
    tab.kind === command.contentType && tab.entityId === command.entityId
  const drawn = drawnTabOpen(model, key, command.tabId, sameContent)
  if (drawn) {
    return drawn
  }
  // One per workspace: a second open shows the tab main holds, now naming the window's live record.
  const workspace = model.workspaces[key]
  const shown = workspace?.tabs.find((tab) => tab.kind === command.contentType)
  if (workspace && shown) {
    return applied(
      sameContent(shown)
        ? model
        : withWorkspace(model, key, {
            ...workspace,
            tabs: workspace.tabs.map((tab) =>
              tab.id === shown.id ? { ...tab, entityId: command.entityId } : tab
            )
          }),
      { tabId: shown.id }
    )
  }
  const tab = {
    id: command.tabId,
    entityId: command.entityId,
    kind: command.contentType,
    createdAt: command.createdAt ?? context.now(),
    customTitle: null,
    color: null,
    ...(command.isPinned ? { isPinned: true } : {})
  }
  const target = withSendersGroup(model, key, command.groupId)
  return applied(placeContentTab(target, key, tab, command, context).model, { tabId: tab.id })
}
