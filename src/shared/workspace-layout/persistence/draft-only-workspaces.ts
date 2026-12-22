import type { WindowViewRecord } from './window-view-record'
import type { WorkspaceLayoutModel } from '../workspace-layout-model'

/** A draft can name a workspace main holds nothing else of. */
export function draftOnlyWorkspaces(
  record: WindowViewRecord,
  workspaces: WorkspaceLayoutModel['workspaces']
): string[] {
  const drafts = record.editorDrafts
  if (!drafts) {
    return []
  }
  return record.workspaces.filter(
    (key) =>
      !Object.hasOwn(workspaces, key) &&
      Object.hasOwn(drafts, key) &&
      Object.values(drafts[key]).some((draft) => draft.file)
  )
}
