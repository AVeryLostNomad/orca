import { GENERAL_SETTING_OWNERS } from './general-setting-anchors'
import type { Translate } from '@/i18n/use-translate'

export type GeneralSubPage = 'folder' | 'worktrees' | 'open-in'
/** Where a setting row lives: a General sub-page, or the top-level Editor section. */
export type GeneralSettingOwner = GeneralSubPage | 'editor'

export function getGeneralSubPageTitle(page: GeneralSubPage, t: Translate): string {
  switch (page) {
    case 'folder':
      return t('settings.general.pages.folder', 'Workspace folder')
    case 'worktrees':
      return t('settings.general.pages.worktrees', 'Worktrees from other tools')
    case 'open-in':
      return t('settings.general.pages.openIn', 'Open in')
  }
}

export function resolveGeneralSubPage(sectionId?: string): GeneralSubPage | null {
  const owner = sectionId ? GENERAL_SETTING_OWNERS[sectionId] : null
  return owner && owner !== 'editor' ? owner : null
}

/** Links written for General's old editor page open the Editor section at the same row. */
export function isEditorSettingAnchor(sectionId?: string): boolean {
  return sectionId !== undefined && GENERAL_SETTING_OWNERS[sectionId] === 'editor'
}
