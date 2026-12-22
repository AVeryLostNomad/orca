import type { BrowserWorkspace } from '../../../../../shared/browser/workspaces/browser-workspace-types'
import type { GitFileStatus } from '../../../../../shared/git/status/git-status-types'
import type {
  WorkspaceVisibleTabType,
  Tab
} from '../../../../../shared/workspace-layout/tab-groups/tab-types'
import type { TerminalTab } from '../../../../../shared/workspace-layout/terminal-tab-types'
import {
  applyPlainShellDisambiguation,
  type PlainShellDisambiguatedLabel
} from '../../../../../shared/workspace-layout/tab-groups/tab-title-resolution'
import type { OpenFile } from '../../../store/slices/editor/types/open-file'
import { normalizeRelativePath } from '../../../../../shared/file-access/cross-platform-path'
import { getPathDecoration } from '../../../../../shared/git/status/git-path-decoration'
import { isVirtualEditorFile } from '@/store/slices/editor/tabs/editor-tab-content-type'
import type { DropIndicator } from '../strip/drop-indicator'
import { reconcileTabOrder } from '../../../lib/workspace/tabs/order/reconcile-tab-order'
import { buildEmbeddedTabBarItem } from '../embedded-tab-bar-items'
import {
  resolveTabIndicatorEdges,
  type HoveredTabInsertion
} from '../../tab-group/drag/tab-insertion'

type TabBarItemBase<Type extends string, Data> = {
  type: Type
  id: string
  unifiedTabId: string
  isPinned: boolean
  data: Data
}

export type TabBarItem =
  | TabBarItemBase<'terminal', TerminalTab & { unifiedTabId?: string }>
  | TabBarItemBase<'editor', OpenFile & { tabId?: string }>
  | TabBarItemBase<'browser', BrowserWorkspace & { tabId?: string }>
  | TabBarItemBase<'simulator', Tab>
  /** A bot group's room, drawn from its unified tab alone like the simulator. */
  | TabBarItemBase<'room', Tab>
  | TabBarItemBase<'vscode', { id: string; label: string }>
  | TabBarItemBase<'datastudio', { id: string; label: string }>
  | TabBarItemBase<'agent-session', Tab & { contentType: 'agent-session' }>

/** The terminal tab as the strip shows it: its title resolved against the generated-titles setting. */
export function resolveTerminalItemTab(
  tab: TerminalTab & { unifiedTabId?: string },
  generatedTitlesEnabled: boolean,
  disambiguated?: PlainShellDisambiguatedLabel
): TerminalTab & { unifiedTabId?: string } {
  return {
    ...tab,
    title: applyPlainShellDisambiguation(tab, generatedTitlesEnabled, disambiguated, tab.title)
  }
}

export function resolveEditorTabGitStatus(
  file: Pick<OpenFile, 'mode' | 'relativePath' | 'filePath'>,
  statusByRelativePath: Map<string, GitFileStatus>
): GitFileStatus | null {
  // Why: a virtual tab's relativePath is its title, which can collide with a real file's path.
  if (file.relativePath === 'All Changes' || isVirtualEditorFile(file)) {
    return null
  }
  // Git paths use '/'; only a Windows tab path's backslashes are separators.
  return getPathDecoration(
    statusByRelativePath,
    normalizeRelativePath(file.relativePath, file.filePath)
  )
}

export function createUnifiedTabLookup(tabs: readonly Tab[], groupId: string): Map<string, Tab> {
  const lookup = new Map<string, Tab>()
  for (const tab of tabs) {
    if (tab.groupId !== groupId) {
      continue
    }
    lookup.set(tab.id, tab)
    if (
      tab.contentType === 'terminal' ||
      tab.contentType === 'browser' ||
      tab.contentType === 'vscode' ||
      tab.contentType === 'datastudio'
    ) {
      lookup.set(tab.entityId, tab)
    }
  }
  return lookup
}

export function buildOrderedTabItems({
  tabBarOrder,
  terminalIds,
  editorFileIds,
  browserTabIds,
  simulatorTabIds,
  codeServerTabIds,
  dataStudioTabIds,
  roomTabIds = [],
  agentSessionTabIds,
  terminalMap,
  editorMap,
  browserMap,
  codeServerMap,
  dataStudioMap,
  agentSessionMap,
  unifiedTabByVisibleId
}: {
  tabBarOrder?: string[]
  terminalIds: string[]
  editorFileIds: string[]
  browserTabIds: string[]
  simulatorTabIds: string[]
  codeServerTabIds: string[]
  dataStudioTabIds: string[]
  roomTabIds?: string[]
  agentSessionTabIds: string[]
  terminalMap: Map<string, TerminalTab & { unifiedTabId?: string }>
  editorMap: Map<string, OpenFile & { tabId?: string }>
  browserMap: Map<string, BrowserWorkspace & { tabId?: string }>
  codeServerMap: Map<string, { id: string; label: string }>
  dataStudioMap: Map<string, { id: string; label: string }>
  agentSessionMap: Map<string, Tab & { contentType: 'agent-session' }>
  unifiedTabByVisibleId: Map<string, Tab>
}): TabBarItem[] {
  const ids = reconcileTabOrder(
    tabBarOrder,
    terminalIds,
    editorFileIds,
    browserTabIds,
    [...simulatorTabIds, ...roomTabIds],
    codeServerTabIds,
    dataStudioTabIds,
    agentSessionTabIds
  )
  const items: TabBarItem[] = []
  for (const id of ids) {
    const terminal = terminalMap.get(id)
    if (terminal) {
      const unifiedTab = unifiedTabByVisibleId.get(id)
      items.push({
        type: 'terminal',
        id,
        unifiedTabId: terminal.unifiedTabId ?? unifiedTab?.id ?? terminal.id,
        isPinned: unifiedTab?.isPinned === true,
        data: terminal
      })
      continue
    }
    const file = editorMap.get(id)
    if (file) {
      const unifiedTab = unifiedTabByVisibleId.get(id) ?? unifiedTabByVisibleId.get(file.id)
      items.push({
        type: 'editor',
        id,
        unifiedTabId: file.tabId ?? unifiedTab?.id ?? file.id,
        isPinned: unifiedTab?.isPinned === true,
        data: file
      })
      continue
    }
    const browserTab = browserMap.get(id)
    if (browserTab) {
      const unifiedTab = unifiedTabByVisibleId.get(id)
      items.push({
        type: 'browser',
        id,
        unifiedTabId: browserTab.tabId ?? unifiedTab?.id ?? browserTab.id,
        isPinned: unifiedTab?.isPinned === true,
        data: browserTab
      })
      continue
    }
    const embeddedItem = buildEmbeddedTabBarItem(
      id,
      codeServerMap,
      dataStudioMap,
      unifiedTabByVisibleId
    )
    if (embeddedItem) {
      items.push(embeddedItem)
      continue
    }
    const recordless = unifiedTabByVisibleId.get(id)
    if (recordless?.contentType === 'simulator' || recordless?.contentType === 'room') {
      items.push({
        type: recordless.contentType,
        id,
        unifiedTabId: recordless.id,
        isPinned: recordless.isPinned === true,
        data: recordless
      })
      continue
    }
    const agentSession = agentSessionMap.get(id)
    if (agentSession) {
      items.push({
        type: 'agent-session',
        id,
        unifiedTabId: agentSession.id,
        isPinned: agentSession.isPinned === true,
        data: agentSession
      })
    }
  }
  return items
}

export function buildTabDropIndicators(
  items: readonly TabBarItem[],
  insertion: HoveredTabInsertion | null
): Map<string, DropIndicator> {
  const indicators = new Map<string, DropIndicator>()
  for (const edge of resolveTabIndicatorEdges(
    items.map((item) => item.id),
    insertion
  )) {
    indicators.set(edge.visibleTabId, edge.side)
  }
  return indicators
}

export function findActiveVisibleTabId(
  items: readonly TabBarItem[],
  active: {
    activeTabId: string | null
    activeFileId?: string | null
    activeBrowserTabId?: string | null
    activeCodeServerTabId?: string | null
    activeDataStudioTabId?: string | null
    activeSimulatorTabId?: string | null
    activeTabType?: WorkspaceVisibleTabType
  }
): string | null {
  const activeItem = items.find((item) => {
    if (item.type === 'terminal') {
      return (
        (active.activeTabType === 'terminal' || active.activeTabType === 'simulator') &&
        item.id === active.activeTabId
      )
    }
    if (item.type === 'browser') {
      return active.activeTabType === 'browser' && item.id === active.activeBrowserTabId
    }
    if (item.type === 'vscode') {
      return active.activeTabType === 'vscode' && item.id === active.activeCodeServerTabId
    }
    if (item.type === 'datastudio') {
      return active.activeTabType === 'datastudio' && item.id === active.activeDataStudioTabId
    }
    if (item.type === 'simulator') {
      return active.activeTabType === 'simulator' && item.id === active.activeSimulatorTabId
    }
    if (item.type === 'agent-session' || item.type === 'room') {
      // Structured-chat callers pass their unified tab ID; the background terminal’s activeTabId cannot identify this item.
      return active.activeTabType === 'agent-session' && item.id === active.activeTabId
    }
    return (
      (active.activeTabType === 'editor' || active.activeTabType === 'simulator') &&
      active.activeFileId === item.id
    )
  })
  return activeItem?.id ?? null
}
