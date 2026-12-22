import type { OpenFile } from '../types/open-file'
import type { AppState } from '../../../types'
import type { Tab } from '../../../../../../shared/workspace-layout/tab-groups/tab-types'
import {
  getEditorClosePlan,
  openFileIdsOfWorkingDocument,
  type WorkingDocumentViewState
} from '../working-document-state'
import { editorPlacementIndex, openFileIndex } from './workspace-editor-files'
import { isEditorTabContentType } from './editor-tab-content-type'
import { hasPendingEntityTab } from '@/runtime/workspace-layout/intents/layout-owner-pending-tabs'

export function editorCloseTarget(state: AppState, id: string) {
  const candidate = editorPlacementIndex(state.unifiedTabsByWorktree).tabById.get(id)
  const tab = candidate && isEditorTabContentType(candidate.contentType) ? candidate : undefined
  const file = openFileIndex(state.openFiles).get(tab?.entityId ?? id)
  return { file, tab }
}

/** Prompt only when closing `viewId` (a file or one of its tabs) removes a dirty document's last view. */
export function needsSavePromptOnClose(state: WorkingDocumentViewState, viewId: string): boolean {
  return getEditorClosePlan(state, [viewId]).dirtyDocumentIds.length > 0
}

export function editorTabNeedsSavePrompt(state: AppState, tab: Tab): boolean {
  return !hasPendingEntityTab(null, tab.entityId) && needsSavePromptOnClose(state, tab.id)
}

/** Reserve one final placement per dirty document whose last views the batch removes. */
export function editorTabsNeedingSavePrompt(state: AppState, tabs: readonly Tab[]): Set<string> {
  const prompts = new Set<string>()
  const plan = getEditorClosePlan(
    state,
    tabs.map((tab) => tab.id)
  )
  for (const documentId of plan.dirtyDocumentIds) {
    if (
      openFileIdsOfWorkingDocument(state, documentId).some((id) => hasPendingEntityTab(null, id))
    ) {
      continue
    }
    const last = tabs.findLast(
      (tab) =>
        state.workingDocumentIdsByTab[tab.id]?.includes(documentId) ||
        state.workingDocumentIdsByTab[tab.entityId]?.includes(documentId)
    )
    if (last) {
      prompts.add(last.id)
    }
  }
  return prompts
}

export function findAdjacentOpenFileId(
  files: readonly OpenFile[],
  closedFileIds: ReadonlySet<string>,
  preferredFileId: string | null
): string | null {
  const preferredIndex = files.findIndex((file) => file.id === preferredFileId)
  const nextFile = files
    .slice(Math.max(preferredIndex + 1, 0))
    .find((file) => !closedFileIds.has(file.id))
  if (nextFile) {
    return nextFile.id
  }
  return (
    files
      .slice(0, Math.max(preferredIndex, 0))
      .toReversed()
      .find((file) => !closedFileIds.has(file.id))?.id ?? null
  )
}
