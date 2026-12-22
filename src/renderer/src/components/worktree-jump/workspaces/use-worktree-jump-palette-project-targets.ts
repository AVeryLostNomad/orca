import { selectFloatingWorkspaceShortcutsActive } from '@/store/slices/keybindings/floating-workspace-shortcuts-selector'
import { getProjectGroupingSettings } from '../../../../../shared/project/grouping/project-grouping-settings'
import { useAppStore } from '@/store/index'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { useMemo } from 'react'
import { buildImportedWorktreesCardCandidates } from '@/components/sidebar/worktree-list/listing/imported-worktrees-card-candidates'
import {
  hasCmdJProjectSearchCandidates,
  searchCmdJProjectResults
} from '@/components/cmd-j/palette-project-results'
import {
  buildCmdJActionResults,
  buildCmdJSettingsResults
} from '@/components/cmd-j/palette-results'
import { getCmdJQuickActions } from '@/components/cmd-j/quick-actions'
import { filterPaletteSettingsResults } from '@/components/cmd-j/palette-filter'
import {
  buildPluginNewFileQuickActions,
  buildPluginQuickActions
} from '@/components/cmd-j/plugin-quick-actions'
import type { ProjectTargetPaletteItem } from '../worktree-jump-palette-model'
import type { WorktreeJumpPaletteFilter } from '../results/use-worktree-jump-palette-filter'
import type { WorktreeJumpPaletteLocalState } from '../state/use-worktree-jump-palette-local-state'
import type { WorktreeJumpPaletteStoreState } from '../state/use-worktree-jump-palette-store-state'
import type { WorktreeJumpPaletteWorktrees } from './use-worktree-jump-palette-worktrees'
import { buildAutomationCommandItems } from '@/components/cmd-j/automation-command-items'
import { buildKeybindingCommandItems } from '@/components/cmd-j/keybinding-command-items'
import { buildQuickCommandItems } from '@/components/cmd-j/quick-command-items'
import { usePackageJsonQuickCommands } from '@/hooks/use-package-json-quick-commands'
import { buildSourceControlCommandItems } from '@/components/cmd-j/source-control-command-items'

type WorktreeJumpPaletteProjectTargetsInput = WorktreeJumpPaletteStoreState &
  WorktreeJumpPaletteFilter &
  Pick<WorktreeJumpPaletteLocalState, 'deferredQuery'> &
  Pick<WorktreeJumpPaletteWorktrees, 'hasQuery'>

export function useWorktreeJumpPaletteProjectTargets({
  visible,
  settingsSections,
  pluginCommands,
  commandBarAutomations,
  pluginNewFiles,
  workspaces,
  repos,
  worktreesByRepo,
  activeWorktreeId,
  pendingVmRepoIds,
  detectedWorktreesByRepo,
  worktreeVisibilityDefaultsByHost,
  pendingWorktreeCreations,
  projectGroups,
  projects,
  projectHostSetups,
  hasQuery,
  deferredQuery,
  filterPredicate,
  matchesProjectSettingsRepoId,
  groupHostIdByGroupId,
  defaultHostId,
  settings
}: WorktreeJumpPaletteProjectTargetsInput) {
  const floatingWorkspaceShortcutsActive = useAppStore(selectFloatingWorkspaceShortcutsActive)
  const groupingSettings = useAppStoreKey('settings', (settings) =>
    getProjectGroupingSettings(settings)
  )
  const baseSettingsResults = useMemo(
    () => buildCmdJSettingsResults(settingsSections),
    [settingsSections]
  )
  const settingsResults = useMemo(
    () => filterPaletteSettingsResults(baseSettingsResults, matchesProjectSettingsRepoId),
    [baseSettingsResults, matchesProjectSettingsRepoId]
  )
  const activeWorktreeRepoId = useMemo(
    () => workspaces.find((worktree) => worktree.id === activeWorktreeId)?.repoId ?? null,
    [activeWorktreeId, workspaces]
  )
  // Same package.json scan as the tab bar's quick commands menu; cached per workspace, so reopening is instant.
  const { commands: packageScripts } = usePackageJsonQuickCommands(
    activeWorktreeId ?? '',
    visible && activeWorktreeRepoId !== null
  )
  const actionResults = useMemo(
    () =>
      buildCmdJActionResults([
        ...getCmdJQuickActions(),
        ...buildKeybindingCommandItems(),
        ...buildSourceControlCommandItems(),
        ...buildQuickCommandItems({
          activeRepoId: activeWorktreeRepoId,
          quickCommands: settings?.terminalQuickCommands,
          packageScripts
        }),
        ...buildAutomationCommandItems(commandBarAutomations),
        ...buildPluginNewFileQuickActions(pluginNewFiles),
        ...buildPluginQuickActions(pluginCommands, floatingWorkspaceShortcutsActive)
      ]),
    [
      activeWorktreeRepoId,
      commandBarAutomations,
      floatingWorkspaceShortcutsActive,
      packageScripts,
      pluginCommands,
      pluginNewFiles,
      settings?.terminalQuickCommands
    ]
  )
  const renderableProjectRepoIds = useMemo(() => {
    const ids = new Set<string>()
    for (const worktree of workspaces) {
      if (!worktree.isArchived) {
        ids.add(worktree.repoId)
      }
    }
    for (const repo of repos) {
      // A VM create's project is not a target until the create adopts its checkout.
      if ((worktreesByRepo[repo.id]?.length ?? 0) === 0 && !pendingVmRepoIds.has(repo.id)) {
        ids.add(repo.id)
      }
    }
    for (const repoId of buildImportedWorktreesCardCandidates({
      repos,
      detectedWorktreesByRepo,
      visibilityDefaultsByHost: worktreeVisibilityDefaultsByHost
    }).keys()) {
      ids.add(repoId)
    }
    for (const creation of Object.values(pendingWorktreeCreations)) {
      ids.add(creation.request.repoId)
    }
    return ids
  }, [
    workspaces,
    detectedWorktreesByRepo,
    pendingWorktreeCreations,
    repos,
    worktreeVisibilityDefaultsByHost,
    worktreesByRepo,
    pendingVmRepoIds
  ])
  const hasAnyProjectSearchCandidates = useMemo(
    () =>
      hasCmdJProjectSearchCandidates({
        projectGroups,
        repos,
        projects,
        projectHostSetups,
        groupingSettings,
        renderableRepoIds: renderableProjectRepoIds
      }),
    [projectGroups, projectHostSetups, groupingSettings, projects, renderableProjectRepoIds, repos]
  )
  const projectTargetItems = useMemo<ProjectTargetPaletteItem[]>(
    () =>
      hasQuery
        ? searchCmdJProjectResults({
            query: deferredQuery,
            projectGroups,
            repos,
            projects,
            projectHostSetups,
            groupingSettings,
            renderableRepoIds: renderableProjectRepoIds
          })
            .filter((result) => {
              if (!filterPredicate) {
                return true
              }
              return result.kind === 'project'
                ? filterPredicate.matchesProjectRowKey(result.rowKey)
                : filterPredicate.matchesGroupHostId(
                    groupHostIdByGroupId.get(result.id.slice('project-group:'.length)) ??
                      defaultHostId
                  )
            })
            .map((result) => ({ id: result.id, type: 'project-target' as const, result }))
        : [],
    [
      deferredQuery,
      defaultHostId,
      filterPredicate,
      groupHostIdByGroupId,
      hasQuery,
      projectGroups,
      projectHostSetups,
      groupingSettings,
      projects,
      renderableProjectRepoIds,
      repos
    ]
  )
  return {
    activeWorktreeRepoId,
    settingsResults,
    actionResults,
    hasAnyProjectSearchCandidates,
    projectTargetItems
  }
}

export type WorktreeJumpPaletteProjectTargets = ReturnType<
  typeof useWorktreeJumpPaletteProjectTargets
>
