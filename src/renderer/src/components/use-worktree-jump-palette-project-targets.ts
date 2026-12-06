import { useMemo } from 'react'
import { buildImportedWorktreesCardCandidates } from '@/components/sidebar/imported-worktrees-card-candidates'
import {
  hasCmdJProjectSearchCandidates,
  searchCmdJProjectResults
} from '@/components/cmd-j/palette-project-results'
import {
  buildCmdJActionResults,
  buildCmdJSettingsResults
} from '@/components/cmd-j/palette-results'
import { getCmdJQuickActions } from '@/components/cmd-j/quick-actions'
import { buildPluginQuickActions } from '@/components/cmd-j/plugin-quick-actions'
import { buildAutomationCommandItems } from '@/components/cmd-j/automation-command-items'
import { buildKeybindingCommandItems } from '@/components/cmd-j/keybinding-command-items'
import { buildQuickCommandItems } from '@/components/cmd-j/quick-command-items'
import { usePackageJsonQuickCommands } from '@/hooks/use-package-json-quick-commands'
import { buildSourceControlCommandItems } from '@/components/cmd-j/source-control-command-items'
import type { ProjectTargetPaletteItem } from './worktree-jump-palette-model'
import type { WorktreeJumpPaletteFilter } from './use-worktree-jump-palette-filter'
import type { WorktreeJumpPaletteLocalState } from './use-worktree-jump-palette-local-state'
import type { WorktreeJumpPaletteStoreState } from './use-worktree-jump-palette-store-state'
import type { WorktreeJumpPaletteWorktrees } from './use-worktree-jump-palette-worktrees'

type WorktreeJumpPaletteProjectTargetsInput = WorktreeJumpPaletteStoreState &
  WorktreeJumpPaletteFilter &
  Pick<WorktreeJumpPaletteLocalState, 'deferredQuery'> &
  Pick<WorktreeJumpPaletteWorktrees, 'hasQuery'>

export function useWorktreeJumpPaletteProjectTargets({
  visible,
  settingsSections,
  pluginCommands,
  commandBarAutomations,
  workspaces,
  repos,
  worktreesByRepo,
  activeWorktreeId,
  detectedWorktreesByRepo,
  worktreeVisibilityDefaultsByHost,
  pendingWorktreeCreations,
  projectGroups,
  projects,
  projectHostSetups,
  hasQuery,
  deferredQuery,
  filterPredicate,
  groupHostIdByGroupId,
  defaultHostId,
  settings
}: WorktreeJumpPaletteProjectTargetsInput) {
  const settingsResults = useMemo(
    () => buildCmdJSettingsResults(settingsSections),
    [settingsSections]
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
        ...buildPluginQuickActions(pluginCommands)
      ]),
    [
      activeWorktreeRepoId,
      commandBarAutomations,
      packageScripts,
      pluginCommands,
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
      if ((worktreesByRepo[repo.id]?.length ?? 0) === 0) {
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
    worktreesByRepo
  ])
  const hasAnyProjectSearchCandidates = useMemo(
    () =>
      hasCmdJProjectSearchCandidates({
        projectGroups,
        repos,
        projects,
        projectHostSetups,
        renderableRepoIds: renderableProjectRepoIds
      }),
    [projectGroups, projectHostSetups, projects, renderableProjectRepoIds, repos]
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
