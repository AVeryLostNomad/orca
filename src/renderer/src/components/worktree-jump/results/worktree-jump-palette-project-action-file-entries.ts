import type { Translate } from '@/i18n/use-translate'
import {
  appendPaletteListEntries,
  type FilePaletteItem,
  type PaletteItem,
  type PaletteListEntry
} from '../worktree-jump-palette-model'

/** Projects & Groups, then Actions & Settings, then Files, each under its header. */
export function appendProjectActionAndFileSections({
  entries,
  projectTargetItems,
  projectTargetOverflowCount,
  middleItems,
  middleOverflowCount,
  fileItems,
  pushOverflowHint,
  handleExpandSection,
  t
}: {
  entries: PaletteListEntry[]
  projectTargetItems: readonly PaletteItem[]
  projectTargetOverflowCount: number
  middleItems: readonly PaletteItem[]
  middleOverflowCount: number
  fileItems: readonly FilePaletteItem[]
  pushOverflowHint: (id: string, overflowCount: number, onSeeMore?: () => void) => void
  handleExpandSection: (sectionKey: string) => void
  t: Translate
}): void {
  if (projectTargetItems.length > 0) {
    entries.push({
      id: '__header_projects_groups__',
      type: 'section-header',
      label: t('auto.components.WorktreeJumpPalette.projectsGroupsHeader', 'Projects & Groups')
    })
    appendPaletteListEntries(entries, projectTargetItems)
    pushOverflowHint('__hint_project_overflow__', projectTargetOverflowCount, () =>
      handleExpandSection('projects')
    )
  }
  if (middleItems.length > 0) {
    entries.push({
      id: '__header_actions_settings__',
      type: 'section-header',
      label: t('auto.components.WorktreeJumpPalette.088d66d980', 'Actions & Settings')
    })
    appendPaletteListEntries(entries, middleItems)
    pushOverflowHint('__hint_middle_overflow__', middleOverflowCount, () =>
      handleExpandSection('middle')
    )
  }
  if (fileItems.length > 0) {
    entries.push({
      id: '__header_files__',
      type: 'section-header',
      label: t('auto.components.WorktreeJumpPalette.filesHeader', 'Files')
    })
    appendPaletteListEntries(entries, fileItems)
  }
}
