import { useMemo } from 'react'
import { useShallow } from '@/store/shallow'
import type { BrowserWorkspace } from '../../../../../shared/browser/workspaces/browser-workspace-types'
import type { TabGroup } from '../../../../../shared/workspace-layout/tab-groups/tab-types'
import type { TerminalTab } from '../../../../../shared/workspace-layout/terminal-tab-types'
import { useAppStore } from '../../../store/index'
import {
  createTabGroupItemSelectors,
  useTabGroupItemProjections
} from './useTabGroupItemProjections'
import { useTabGroupTabCloseCommands } from './useTabGroupTabCloseCommands'
import { useTabGroupCloseScopeCommands } from './useTabGroupCloseScopeCommands'
import { useTabGroupActivationCommands } from './useTabGroupActivationCommands'
import { useTabGroupCreationCommands } from './useTabGroupCreationCommands'
import { appStoreActions } from '@/store/actions'
import type { CodeServerTab } from '../../../../../shared/code-server-types'
import type { DataStudioTab } from '../../../../../shared/data-studio-types'

const EMPTY_GROUPS: readonly TabGroup[] = []
const EMPTY_BROWSER_TABS: readonly BrowserWorkspace[] = []
const EMPTY_CODE_SERVER_TABS: readonly CodeServerTab[] = []
const EMPTY_DATA_STUDIO_TABS: readonly DataStudioTab[] = []
const EMPTY_TERMINAL_TABS: readonly TerminalTab[] = []

export function useTabGroupWorkspaceModel({
  groupId,
  worktreeId
}: {
  groupId: string
  worktreeId: string
}) {
  const {
    selectGroupTabs,
    selectEditorItems,
    selectExpandedPaneByTabId,
    selectTerminalLayoutsByTabId
  } = useMemo(() => createTabGroupItemSelectors(worktreeId, groupId), [worktreeId, groupId])
  const worktreeState = useAppStore(
    useShallow((state) => ({
      // Why: reuse stable EMPTY_* fallbacks; fresh `?? []` arrays break Zustand v5 snapshot identity and cause an infinite render loop.
      groups: state.groupsByWorktree[worktreeId] ?? EMPTY_GROUPS,
      groupTabs: selectGroupTabs(state),
      terminalTabs: state.tabsByWorktree[worktreeId] ?? EMPTY_TERMINAL_TABS,
      browserTabs: state.browserTabsByWorktree[worktreeId] ?? EMPTY_BROWSER_TABS,
      codeServerTabs: state.codeServerTabsByWorktree[worktreeId] ?? EMPTY_CODE_SERVER_TABS,
      dataStudioTabs: state.dataStudioTabsByWorktree[worktreeId] ?? EMPTY_DATA_STUDIO_TABS,
      expandedPaneByTabId: selectExpandedPaneByTabId(state),
      terminalLayoutsByTabId: selectTerminalLayoutsByTabId(state),
      generatedTabTitlesEnabled: state.settings?.tabAutoGenerateTitle === true,
      mobileEmulatorEnabled: state.settings?.mobileEmulatorEnabled !== false
    }))
  )
  const editorItems = useAppStore(selectEditorItems)

  const focusGroup = appStoreActions.focusGroup
  const makePreviewFilePermanent = appStoreActions.makePreviewFilePermanent
  const pinFile = appStoreActions.pinFile
  const setTabCustomTitle = appStoreActions.setTabCustomTitle
  const setTabColor = appStoreActions.setTabColor

  const {
    group,
    groupTabs,
    activeTab,
    terminalTabs,
    browserItems,
    codeServerItems,
    dataStudioItems,
    agentSessionItems,
    tabBarOrder
  } = useTabGroupItemProjections({ groupId, worktreeId, worktreeState })

  const { closeItem, closeMany } = useTabGroupTabCloseCommands({ worktreeId })

  const { closeGroup, closeAllEditorTabsInGroup, closeOthers, closeToRight, closeToLeft } =
    useTabGroupCloseScopeCommands({
      groupId,
      worktreeId,
      closeItem,
      closeMany
    })

  const {
    activateTerminal,
    toggleTerminalPaneExpand,
    activateEditor,
    activateBrowser,
    activateCodeServer,
    activateDataStudio,
    activateAgentSession
  } = useTabGroupActivationCommands({ groupId, worktreeId, groupTabs, worktreeState })

  const creationCommands = useTabGroupCreationCommands({ groupId, worktreeId, worktreeState })

  return {
    group,
    activeTab,
    browserItems,
    codeServerItems,
    dataStudioItems,
    editorItems,
    agentSessionItems,
    terminalTabs,
    tabBarOrder,
    groupTabs,
    expandedPaneByTabId: worktreeState.expandedPaneByTabId,
    commands: {
      focusGroup: () => {
        focusGroup(worktreeId, groupId)
      },
      activateAgentSession,
      activateBrowser,
      activateCodeServer,
      activateDataStudio,
      activateEditor,
      activateTerminal,
      closeAllEditorTabsInGroup,
      closeGroup,
      closeItem,
      closeOthers,
      closeToRight,
      closeToLeft,
      ...creationCommands,
      makePreviewFilePermanent,
      pinFile,
      setTabColor,
      setTabCustomTitle,
      toggleTerminalPaneExpand
    }
  }
}
