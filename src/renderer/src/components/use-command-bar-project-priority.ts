import { useMemo } from 'react'
import {
  partitionCurrentProjectFirst,
  prioritizeCurrentProjectWithinQuality,
  resolveCommandBarPreferences,
  type CommandBarSettings
} from '../../../shared/command-bar-preferences'
import { QUICK_COMMAND_ACTION_ID_PREFIX } from '@/components/cmd-j/quick-command-items'
import type {
  OpenTabPaletteItem,
  PaletteItem,
  ProjectTargetPaletteItem,
  QuickActionPaletteItem,
  SettingsPaletteItem,
  WorktreePaletteItem
} from './worktree-jump/worktree-jump-palette-model'

type MiddleItem = SettingsPaletteItem | QuickActionPaletteItem

function paletteItemWorktreeId(item: PaletteItem): string | null {
  switch (item.type) {
    case 'worktree':
      return item.worktree.id
    case 'browser-page':
    case 'simulator-tab':
    case 'workspace-tab':
      return item.result.worktreeId
    case 'bot-scope-action':
    case 'extra':
    case 'project-target':
    case 'quick-action':
    case 'settings':
    case 'task':
      return null
  }
}

function isQuickCommandItem(item: MiddleItem): item is QuickActionPaletteItem {
  return item.type === 'quick-action' && item.result.id.startsWith(QUICK_COMMAND_ACTION_ID_PREFIX)
}

/** Applies Settings > Command Bar: hides disabled sections and lifts the active project's rows. */
export function useCommandBarProjectPriority({
  hasQuery,
  settings,
  workspaces,
  activeWorktreeRepoId,
  worktreeItems,
  openTabItems,
  recentTabItems,
  projectTargetItems,
  middleItems,
  quickCommandItems
}: {
  hasQuery: boolean
  settings: CommandBarSettings | null | undefined
  workspaces: readonly { id: string; repoId: string }[]
  activeWorktreeRepoId: string | null
  worktreeItems: WorktreePaletteItem[]
  openTabItems: OpenTabPaletteItem[]
  recentTabItems: PaletteItem[]
  projectTargetItems: ProjectTargetPaletteItem[]
  middleItems: MiddleItem[]
  quickCommandItems: QuickActionPaletteItem[]
}) {
  const preferences = useMemo(() => resolveCommandBarPreferences(settings), [settings])
  const isCurrentProject = useMemo(() => {
    const repoIdByWorktreeId = new Map(workspaces.map((entry) => [entry.id, entry.repoId]))
    return (item: PaletteItem): boolean => {
      if (!preferences.prioritizeCurrentProject || activeWorktreeRepoId === null) {
        return false
      }
      const worktreeId = paletteItemWorktreeId(item)
      return worktreeId !== null && repoIdByWorktreeId.get(worktreeId) === activeWorktreeRepoId
    }
  }, [activeWorktreeRepoId, preferences.prioritizeCurrentProject, workspaces])

  const prioritizedWorktreeItems = useMemo(() => {
    if (!(hasQuery ? preferences.searchWorkspaces : preferences.showRecentWorkspaces)) {
      return []
    }
    return hasQuery
      ? prioritizeCurrentProjectWithinQuality(
          worktreeItems,
          (item) => item.match.qualityClass,
          isCurrentProject
        )
      : partitionCurrentProjectFirst(worktreeItems, isCurrentProject)
  }, [hasQuery, isCurrentProject, preferences, worktreeItems])

  const prioritizedOpenTabItems = useMemo(
    () =>
      preferences.searchOpenTabs
        ? prioritizeCurrentProjectWithinQuality(
            openTabItems,
            (item) => item.result.qualityClass,
            isCurrentProject
          )
        : [],
    [isCurrentProject, openTabItems, preferences.searchOpenTabs]
  )

  const prioritizedRecentTabItems = useMemo(
    () =>
      preferences.showRecentTabs
        ? partitionCurrentProjectFirst(recentTabItems, isCurrentProject)
        : [],
    [isCurrentProject, preferences.showRecentTabs, recentTabItems]
  )

  const visibleProjectTargetItems = useMemo(
    () => (preferences.searchProjects ? projectTargetItems : []),
    [preferences.searchProjects, projectTargetItems]
  )

  // Matching quick commands get their own leading section; the rest stay in Actions & Settings.
  const { visibleMiddleItems, visibleQuickCommandItems } = useMemo(() => {
    const liftQuickCommands = preferences.showQuickCommands
    const remaining = liftQuickCommands
      ? middleItems.filter((item) => !isQuickCommandItem(item))
      : middleItems
    return {
      visibleMiddleItems: preferences.searchActionsAndSettings ? remaining : [],
      visibleQuickCommandItems: !liftQuickCommands
        ? []
        : hasQuery
          ? middleItems.filter(isQuickCommandItem)
          : quickCommandItems
    }
  }, [hasQuery, middleItems, preferences, quickCommandItems])

  return {
    worktreeItems: prioritizedWorktreeItems,
    openTabItems: prioritizedOpenTabItems,
    recentTabItems: prioritizedRecentTabItems,
    projectTargetItems: visibleProjectTargetItems,
    middleItems: visibleMiddleItems,
    quickCommandItems: visibleQuickCommandItems
  }
}
