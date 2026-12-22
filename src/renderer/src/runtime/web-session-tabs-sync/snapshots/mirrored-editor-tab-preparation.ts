import { getWorkingDocumentForFile } from '../../../store/slices/editor/working-document-state'
import { adoptPublishedRuntimeEditorTab } from '../../runtime-editor-tab-publish'
import { resolveWebSessionVisibleTabId } from '../navigation/web-session-focus-intent'
import type { WebSessionExistingTabIndex } from '../placement/web-session-existing-tab-index'
import type { MirroredEditorTab } from '../state'
import { buildMirroredEditorTabs } from '../tab-projection/tab-builders'
import type { prepareWebSessionTabsSnapshotBase } from './apply-preparation-base'

/** The snapshot's editor tabs, keeping local unsaved edits and settling this window's own publishes. */
export function prepareMirroredEditorTabs(
  {
    state,
    snapshot,
    environmentId,
    worktreeId,
    now,
    navigationIntentTab
  }: ReturnType<typeof prepareWebSessionTabsSnapshotBase>,
  {
    existingTabIndex,
    hostGroupIdByTabId,
    targetGroupId,
    sortOffset
  }: {
    existingTabIndex: WebSessionExistingTabIndex
    hostGroupIdByTabId: ReadonlyMap<string, string>
    targetGroupId: string
    sortOffset: number
  }
): MirroredEditorTab[] {
  // Why: a tab the user closed before its host echo arrived must not flash back open.
  return buildMirroredEditorTabs(
    snapshot,
    environmentId,
    state.openFiles,
    existingTabIndex,
    hostGroupIdByTabId,
    targetGroupId,
    sortOffset,
    now,
    (fileId) =>
      getWorkingDocumentForFile(
        {
          workingDocuments: state.workingDocuments ?? {},
          workingDocumentIdsByTab: state.workingDocumentIdsByTab ?? {},
          unifiedTabsByWorktree: state.unifiedTabsByWorktree
        },
        fileId
      )?.isDirty === true,
    navigationIntentTab?.id ?? resolveWebSessionVisibleTabId(state, worktreeId)
  ).filter((entry) => !adoptPublishedRuntimeEditorTab(environmentId, entry.file, entry.hostTabId))
}
