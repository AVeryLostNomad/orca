import { toast } from 'sonner'
import { useAppStore } from '../../../store/index'
import { openNewTerminalTabInWorkspace } from '../../../store/terminals/tabs/creation/terminal-active-workspace-creation'
import { createWebRuntimeSessionBrowserTab } from '../../../runtime/browser/creation/web-runtime-browser-creation'
import { openTabBarEntry } from '../../tab-bar/create-entry/tab-create-entry-action'
import type { TabCreateEntryArgs } from '../../tab-bar/create-entry/tab-create-entry-action'
import { openMobileEmulatorTab } from '@/lib/simulator/launch/open-mobile-emulator-tab'
import {
  ensureSimulatorTab,
  getSimulatorTabForWorktree
} from '@/lib/simulator/tabs/ensure-simulator-tab'
import {
  buildDuplicatedBrowserTabOptions,
  resolveDuplicatedRemoteBrowserProfileId
} from '@/lib/browser/workspace/duplicate-browser-tab-options'
import {
  getExecutionHostIdForWorktree,
  runtimeEnvironmentIdOrLocalUnlessTwin
} from '@/lib/workspace/ownership/worktree-runtime-owner'
import { browserWorkspaceHasRemoteOwner } from '@/runtime/browser/ownership/remote-browser-tab-ownership'
import { getClientCreationActionPolicy } from '@/lib/workspace/creation/surface-policy/client-creation-action-policy'
import { useTranslate } from '@/i18n/use-translate'
import type { TabGroupWorktreeSnapshot } from './useTabGroupItemProjections'
import { appStoreActions } from '@/store/actions'
import { openPopupTerminal } from '@/lib/open-popup-terminal'
import { isEmbeddedEditorSupported } from '@/lib/embedded-editor-support'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../../shared/execution-host/execution-host'
import { getRepoIdFromWorktreeId } from '../../../../../shared/worktree/id'
import { getRendererAppPlatform } from '@/app-shell/platform/renderer-app-platform'

export function useTabGroupCreationCommands({
  groupId,
  worktreeId,
  worktreeState
}: {
  groupId: string
  worktreeId: string
  worktreeState: Pick<TabGroupWorktreeSnapshot, 'mobileEmulatorEnabled'>
}) {
  const t = useTranslate()
  const createBrowserTab = appStoreActions.createBrowserTab
  const openNewBrowserTabInActiveWorkspace = appStoreActions.openNewBrowserTabInActiveWorkspace
  const openNewMarkdownInActiveWorkspace = appStoreActions.openNewMarkdownInActiveWorkspace
  const createCodeServerTab = appStoreActions.createCodeServerTab
  const createDataStudioTab = appStoreActions.createDataStudioTab
  const openNewScratchFileInActiveWorkspace = appStoreActions.openNewScratchFileInActiveWorkspace

  return {
    newBrowserTab: () => {
      void openNewBrowserTabInActiveWorkspace(groupId).catch((error) => {
        toast.error(error instanceof Error ? error.message : String(error))
      })
    },
    newVSCodeTab: () => {
      const state = useAppStore.getState()
      // Real safety boundary: code-server only runs against local checkouts
      // (menu gating is just UX; SSH/remote case included).
      const isLocal = getExecutionHostIdForWorktree(state, worktreeId) === LOCAL_EXECUTION_HOST_ID
      if (!isLocal || !isEmbeddedEditorSupported()) {
        return
      }
      const worktree = state.getKnownWorktreeById(worktreeId)
      const folderPath = worktree?.path
      if (!folderPath) {
        return
      }
      // Every embedded editor tab reads "VS Code" — the title never varies per worktree.
      createCodeServerTab(
        worktreeId,
        folderPath,
        t('auto.components.tab.bar.CodeServerTab.title', 'VS Code')
      )
    },
    newDataStudioTab: () => {
      const state = useAppStore.getState()
      const platform = getRendererAppPlatform()
      // Real safety boundary: the per-repo ADS server only runs against local
      // checkouts (menu gating is just UX; SSH/remote case included).
      const isLocal = getExecutionHostIdForWorktree(state, worktreeId) === LOCAL_EXECUTION_HOST_ID
      if (!isLocal || (platform !== 'darwin' && platform !== 'linux' && platform !== 'win32')) {
        return
      }
      const worktree = state.getKnownWorktreeById(worktreeId)
      const folderPath = worktree?.path
      // Connections are per repo; a workspace without a real repo (group folder
      // workspaces) has nowhere to scope them.
      const repoId = getRepoIdFromWorktreeId(worktreeId)
      if (!folderPath || !state.repos.some((repo) => repo.id === repoId)) {
        return
      }
      createDataStudioTab(
        worktreeId,
        repoId,
        folderPath,
        t('auto.components.tab.bar.DataStudioTab.title', 'Data Studio')
      )
    },
    newSimulatorTab: worktreeState.mobileEmulatorEnabled
      ? () => {
          if (getSimulatorTabForWorktree(worktreeId)) {
            void ensureSimulatorTab(worktreeId, { surfacePane: true })
            return
          }
          void openMobileEmulatorTab(worktreeId, {
            placement: 'rightSplit',
            targetGroupId: groupId
          }).catch((error) => {
            toast.error(error instanceof Error ? error.message : String(error))
          })
        }
      : undefined,
    openEntry: async (args: TabCreateEntryArgs) => {
      await openTabBarEntry(args)
    },
    duplicateBrowserTab: (browserTabId: string, sourceUnifiedTabId: string) => {
      void (async () => {
        const state = useAppStore.getState()
        const tabs = state.browserTabsByWorktree[worktreeId] ?? []
        const source = tabs.find((t) => t.id === browserTabId)
        if (!source) {
          return
        }
        const runtimeEnvironmentId = runtimeEnvironmentIdOrLocalUnlessTwin(state, worktreeId)
        const browserAvailability = getClientCreationActionPolicy(state, worktreeId)[
          'managed-browser'
        ]
        if (browserAvailability.state !== 'enabled') {
          throw new Error(browserAvailability.reason)
        }
        if (
          browserAvailability.provider === 'paired-runtime' &&
          browserWorkspaceHasRemoteOwner(state, source.id, runtimeEnvironmentId)
        ) {
          const created = await createWebRuntimeSessionBrowserTab({
            worktreeId,
            environmentId: runtimeEnvironmentId,
            url: source.url,
            profileId: resolveDuplicatedRemoteBrowserProfileId(state, source),
            targetGroupId: groupId,
            clientAfterTabId: sourceUnifiedTabId
          })
          if (created) {
            return
          }
          throw new Error(
            t(
              'auto.components.tab.group.useTabGroupCreationCommands.duplicateBrowserTabFailed',
              'The paired runtime could not duplicate the managed browser tab.'
            )
          )
        }
        // Why no targetGroupId: a source-following duplicate joins the source's live group.
        createBrowserTab(worktreeId, source.url, {
          ...buildDuplicatedBrowserTabOptions(source),
          ...(runtimeEnvironmentId ? { browserRuntimeEnvironmentId: null } : {}),
          afterTabId: sourceUnifiedTabId
        })
      })().catch((error) => {
        toast.error(error instanceof Error ? error.message : String(error))
      })
    },
    // Why: target the owning group explicitly; the "+" menu can fire from an unfocused panel without updating global group focus.
    newFileTab: async () => {
      await openNewMarkdownInActiveWorkspace(groupId)
    },
    newScratchFileTab: async () => {
      await openNewScratchFileInActiveWorkspace(groupId)
    },
    newTerminalTab: () => {
      void openNewTerminalTabInWorkspace(useAppStore.getState, worktreeId, groupId)
    },
    newPopupTerminal: () => {
      openPopupTerminal(worktreeId)
    },
    newTerminalWithShell: (shellOverride: string) => {
      void openNewTerminalTabInWorkspace(useAppStore.getState, worktreeId, groupId, {
        shell: shellOverride
      })
    }
  }
}
