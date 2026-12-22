import { translate } from '@/i18n/i18n'
import type { Translate } from '@/i18n/use-translate'
import type { WorktreeJumpPaletteController } from '../use-worktree-jump-palette-controller'

export function getWorktreeJumpPaletteResultCount(
  controller: WorktreeJumpPaletteController
): number {
  if (controller.paletteMode === 'files') {
    return controller.fileItems.length + Number(controller.showQuickAi)
  }
  return controller.hasQuery
    ? controller.worktreeItems.length +
        controller.projectTargetItems.length +
        controller.middleItems.length +
        controller.openTabItems.length +
        controller.taskItems.length +
        controller.fileItems.length +
        Number(controller.showQuickAi) +
        controller.extraSections.reduce((count, section) => count + section.items.length, 0)
    : controller.selectableItems.length
}

export function getWorktreeJumpPaletteEmptyState(
  controller: WorktreeJumpPaletteController,
  t: Translate = translate
): {
  title: string
  subtitle: string
} {
  if (controller.symbolQuery !== null) {
    return {
      title:
        controller.symbolQuery.length < 2
          ? t(
              'quickOpen.workspaceSymbolsPrompt',
              'Type at least 2 characters after # to search symbols across the workspace.'
            )
          : t('quickOpen.workspaceSymbolsEmpty', 'No matching symbols.'),
      subtitle: ''
    }
  }
  if (controller.paletteMode === 'files') {
    return {
      title: t('auto.components.QuickOpen.74e2e1b3e4', 'No matching files.'),
      subtitle: ''
    }
  }
  if (controller.filterActive) {
    return {
      title: t('worktreeJumpPalette.filter.emptyTitle', 'No results match the active filter'),
      subtitle: t(
        'worktreeJumpPalette.filter.emptySubtitle',
        'Clear the filter above, or widen it to more hosts and projects.'
      )
    }
  }
  if (
    (controller.hasAnySearchableWorktrees ||
      controller.hasAnyProjectSearchCandidates ||
      controller.hasAnyMiddleResults ||
      controller.hasAnyOpenTabs) &&
    controller.hasQuery
  ) {
    return {
      title: t('worktreeJumpPalette.noMatches', 'No matches'),
      subtitle: ''
    }
  }
  if (!controller.hasQuery && controller.hasAnyWorktrees && !controller.hasAnyOpenTabs) {
    return {
      title: t('auto.components.WorktreeJumpPalette.f60f8730be', 'No other worktrees to switch to'),
      subtitle: t(
        'auto.components.WorktreeJumpPalette.b781ae05e3',
        'Type to search worktrees, settings, tabs, and actions.'
      )
    }
  }
  return {
    title: t(
      'auto.components.WorktreeJumpPalette.1628fd7dfa',
      'No active worktrees, settings, actions, or open tabs'
    ),
    subtitle: t(
      'auto.components.WorktreeJumpPalette.f7fda8d562',
      'Create a worktree or open a tab in Orca to get started.'
    )
  }
}
