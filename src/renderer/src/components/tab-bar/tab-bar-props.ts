import type { BrowserWorkspace } from '../../../../shared/browser/workspaces/browser-workspace-types'
import type { ClientHostedBrowserRow } from '../../../../shared/browser/client-hosting/client-hosted-browser-rows'
import type {
  WorkspaceVisibleTabType,
  Tab
} from '../../../../shared/workspace-layout/tab-groups/tab-types'
import type { TerminalTab } from '../../../../shared/workspace-layout/terminal-tab-types'
import type { OpenFile } from '../../store/slices/editor/types/open-file'
import type { HoveredTabInsertion } from '../tab-group/drag/tab-insertion'
import type { TabCreateEntryArgs } from './create-entry/tab-create-entry-action'

export type TabBarProps = {
  tabs: (TerminalTab & { unifiedTabId?: string })[]
  activeTabId: string | null
  groupId?: string
  /** Reveals this group's selected tab when focus moves into a split. */
  isFocused?: boolean
  worktreeId: string
  expandedPaneByTabId: Record<string, boolean>
  onActivate: (tabId: string) => void
  onClose: (tabId: string) => void
  onCloseOthers: (tabId: string) => void
  onCloseToRight: (tabId: string) => void
  onCloseToLeft: (tabId: string) => void
  /** Set only when this group is one of several splits. */
  onCloseSplitPane?: () => void
  onNewTerminalTab: () => void
  onNewPopupTerminal?: () => void
  onNewTerminalWithShell?: (shell: string) => void
  onNewBrowserTab: () => void
  /** Absent for surfaces without a real local checkout (e.g. floating terminal). */
  onNewVSCodeTab?: () => void
  /** Absent for surfaces without a repo-backed workspace (e.g. floating terminal). */
  onNewDataStudioTab?: () => void
  onNewSimulatorTab?: () => void
  onOpenEntry?: (args: TabCreateEntryArgs) => Promise<void>
  terminalOnly?: boolean
  showAgentLaunchItems?: boolean
  onNewFileTab?: () => void
  /** Creates a throwaway scratch file tab (local scratch dir, deleted on close). */
  onNewScratchFileTab?: () => void
  onOpenFileTab?: () => void
  onSetCustomTitle: (tabId: string, title: string | null) => void
  onSetTabColor: (tabId: string, color: string | null) => void
  onTogglePaneExpand: (tabId: string) => void
  editorFiles?: (OpenFile & { tabId?: string })[]
  browserTabs?: (BrowserWorkspace & { tabId?: string })[]
  codeServerTabs?: { id: string; label: string }[]
  dataStudioTabs?: { id: string; label: string }[]
  /** Pages rendering on a paired client. Appended after the real tabs; never part of tab order. */
  clientHostedBrowserRows?: readonly ClientHostedBrowserRow[]
  /** The group's own active tab at render time; a client-hosted selection dies when it moves. */
  groupActiveTabId?: string | null
  agentSessionTabs?: (Tab & { contentType: 'agent-session' })[]
  activeFileId?: string | null
  activeBrowserTabId?: string | null
  activeCodeServerTabId?: string | null
  activeDataStudioTabId?: string | null
  activeSimulatorTabId?: string | null
  activeTabType?: WorkspaceVisibleTabType
  onActivateFile?: (fileId: string) => void
  onCloseFile?: (fileId: string) => void
  onActivateBrowserTab?: (tabId: string) => void
  onActivateAgentSession?: (tabId: string) => void
  onCloseBrowserTab?: (tabId: string) => void
  onDuplicateBrowserTab?: (tabId: string, unifiedTabId: string) => void
  onActivateCodeServerTab?: (tabId: string) => void
  onCloseCodeServerTab?: (tabId: string) => void
  onActivateDataStudioTab?: (tabId: string) => void
  onCloseDataStudioTab?: (tabId: string) => void
  onCloseAllFiles?: () => void
  onMakePreviewFilePermanent?: (fileId: string, tabId?: string) => void
  onPinFile?: (fileId: string, tabId?: string) => void
  tabBarOrder?: string[]
  hoveredTabInsertion?: HoveredTabInsertion | null
  /** Permanent icon-only notes chip rendered before the sortable tabs (floating workspace only). */
  workspaceNotesTab?: { tabId: string; isActive: boolean; onActivate: () => void }
}
