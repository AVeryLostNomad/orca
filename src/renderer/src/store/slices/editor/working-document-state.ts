import type { EditorDraft } from '../../../../../shared/workspace-layout/persistence/workspace-layout-beside'
import type { AppState } from '../../types'
import type { OpenFile } from './types/open-file'
import type { OpenFilePathRekey } from './types/open-file-path-rekey'
import {
  getWorkingDocumentId,
  type WorkingDocument,
  type WorkingDocumentExternalStatePatch,
  type WorkingDocumentId,
  type WorkingDocumentRekey,
  type WorkingDocumentTarget
} from './working-document'

export type FrameEditorDraftBaseline = {
  readonly draft: EditorDraft | null
  /** True once this window locally edited or cleared the file after receiving it (ABA guard, H5). */
  readonly locallyEdited: boolean
}

export type WorkingDocumentState = {
  workingDocuments: Record<WorkingDocumentId, WorkingDocument>
  workingDocumentIdsByTab: Record<string, readonly WorkingDocumentId[]>
  /** Last draft baseline each open file received from main's layout frame; never persisted. */
  frameEditorDraftsByFileId: Record<string, FrameEditorDraftBaseline>
  retainWorkingDocument: (tabId: string, target: WorkingDocumentTarget) => WorkingDocumentId
  setWorkingDocumentLoadState: (
    id: WorkingDocumentId,
    expectedRevision: number,
    loadState: 'loading' | 'error',
    loadError?: string
  ) => void
  acceptWorkingDocumentLoad: (
    id: WorkingDocumentId,
    expectedRevision: number,
    content: string,
    diskSignature: string | undefined,
    /** False when the copy can't be saved where it was read from. */
    writable?: boolean
  ) => void
  discardWorkingDocumentEdits: (
    id: WorkingDocumentId,
    content: string,
    diskSignature: string | undefined
  ) => void
  /** Holds recovered unsaved text over the disk version it was typed on. */
  restoreWorkingDocumentDraft: (
    id: WorkingDocumentId,
    content: string,
    diskSignature: string | undefined
  ) => void
  /** Dirty state of edits the document's text does not hold (bytes documents, unflushed frames). */
  setWorkingDocumentHeldDirty: (id: WorkingDocumentId, isDirty: boolean) => void
  setWorkingDocumentDiskBaseline: (id: WorkingDocumentId, diskSignature: string | undefined) => void
  setWorkingDocumentContent: (id: WorkingDocumentId, content: string) => void
  commitWorkingDocumentSave: (
    id: WorkingDocumentId,
    savedContent: string,
    savedSignature: string | undefined
  ) => void
  setWorkingDocumentExternalState: (
    id: WorkingDocumentId,
    patch: WorkingDocumentExternalStatePatch
  ) => void
  releaseWorkingDocumentsForTab: (tabId: string) => void
  /** Final close discard after save quiescence. Shared documents remain untouched until their last owner releases. */
  discardWorkingDocument: (id: WorkingDocumentId) => void
}

export function getWorkingDocumentIdsForTab(
  state: Pick<WorkingDocumentState, 'workingDocumentIdsByTab'>,
  tabId: string
): readonly WorkingDocumentId[] {
  return state.workingDocumentIdsByTab[tabId] ?? []
}

export function getWorkingDocumentForTab(
  state: Pick<WorkingDocumentState, 'workingDocuments' | 'workingDocumentIdsByTab'>,
  tabId: string
): WorkingDocument | undefined {
  const id = state.workingDocumentIdsByTab[tabId]?.[0]
  return id ? state.workingDocuments[id] : undefined
}

export type WorkingDocumentViewState = Pick<
  AppState,
  'workingDocuments' | 'workingDocumentIdsByTab' | 'unifiedTabsByWorktree'
>

export const SEAM_WORKING_DOCUMENT_VIEW_FIELDS = [
  'workingDocuments',
  'workingDocumentIdsByTab',
  'unifiedTabsByWorktree'
] as const satisfies readonly (keyof WorkingDocumentViewState)[]

type TabFileIndex = { tabIdsByFileId: Map<string, string[]>; fileIdByTabId: Map<string, string> }

const EMPTY_TAB_FILE_INDEX: TabFileIndex = { tabIdsByFileId: new Map(), fileIdByTabId: new Map() }
const tabFileIndexes = new WeakMap<AppState['unifiedTabsByWorktree'], TabFileIndex>()

function tabFileIndexOf(tabs: AppState['unifiedTabsByWorktree'] | undefined): TabFileIndex {
  if (!tabs) {
    return EMPTY_TAB_FILE_INDEX
  }
  let index = tabFileIndexes.get(tabs)
  if (!index) {
    index = { tabIdsByFileId: new Map(), fileIdByTabId: new Map() }
    for (const rows of Object.values(tabs)) {
      for (const tab of rows) {
        index.fileIdByTabId.set(tab.id, tab.entityId)
        const tabIds = index.tabIdsByFileId.get(tab.entityId)
        if (tabIds) {
          tabIds.push(tab.id)
        } else {
          index.tabIdsByFileId.set(tab.entityId, [tab.id])
        }
      }
    }
    tabFileIndexes.set(tabs, index)
  }
  return index
}

/** Every view id a file's documents can be retained under: its tabs, and itself when it has none. */
export function workingDocumentViewIdsOfFile(
  state: Pick<AppState, 'unifiedTabsByWorktree'>,
  fileId: string
): readonly string[] {
  return [fileId, ...(tabFileIndexOf(state.unifiedTabsByWorktree).tabIdsByFileId.get(fileId) ?? [])]
}

export function getWorkingDocumentForFile(
  state: WorkingDocumentViewState,
  fileId: string
): WorkingDocument | undefined {
  for (const viewId of workingDocumentViewIdsOfFile(state, fileId)) {
    const document = getWorkingDocumentForTab(state, viewId)
    if (document) {
      return document
    }
  }
  return undefined
}

/** The open files showing `id`, whichever workspace or split their tabs are in. */
export function openFileIdsOfWorkingDocument(
  state: WorkingDocumentViewState,
  id: WorkingDocumentId
): string[] {
  const { fileIdByTabId } = tabFileIndexOf(state.unifiedTabsByWorktree)
  const fileIds = new Set<string>()
  for (const [viewId, ids] of Object.entries(state.workingDocumentIdsByTab)) {
    if (ids.includes(id)) {
      fileIds.add(fileIdByTabId.get(viewId) ?? viewId)
    }
  }
  return [...fileIds]
}

/** `fileId` and every other open file showing its document. */
export function workingDocumentSiblingFileIds(
  state: WorkingDocumentViewState,
  fileId: string
): string[] {
  const document = getWorkingDocumentForFile(state, fileId)
  return document
    ? [...new Set([fileId, ...openFileIdsOfWorkingDocument(state, document.id)])]
    : [fileId]
}

/** Where renaming these open files moves their documents. */
export function workingDocumentRekeysOf(
  state: WorkingDocumentViewState,
  rekeys: readonly Pick<OpenFilePathRekey, 'oldFileId' | 'oldFilePath' | 'newFilePath'>[]
): WorkingDocumentRekey[] {
  const moves = new Map<WorkingDocumentId, WorkingDocumentId>()
  for (const { oldFileId, newFilePath } of rekeys) {
    const document = getWorkingDocumentForFile(state, oldFileId)
    if (document) {
      moves.set(document.id, getWorkingDocumentId(document.target.owner, newFilePath))
    }
  }
  return [...moves].map(([oldId, newId]) => ({ oldId, newId }))
}

type UnsavedTextState = WorkingDocumentViewState & Pick<AppState, 'openFiles'>
type UnsavedText = Readonly<Record<string, string>>

const NO_UNSAVED_TEXT: UnsavedText = Object.freeze({})
let unsavedTextSource: UnsavedTextState | null = null
let unsavedText = NO_UNSAVED_TEXT

/** Unsaved text by open file id. Keeps its identity until some file's unsaved text changes. */
export function selectUnsavedEditorText(state: UnsavedTextState): UnsavedText {
  const source = unsavedTextSource
  if (
    source &&
    source.workingDocuments === state.workingDocuments &&
    source.workingDocumentIdsByTab === state.workingDocumentIdsByTab &&
    source.unifiedTabsByWorktree === state.unifiedTabsByWorktree &&
    source.openFiles === state.openFiles
  ) {
    return unsavedText
  }
  unsavedTextSource = {
    workingDocuments: state.workingDocuments,
    workingDocumentIdsByTab: state.workingDocumentIdsByTab,
    unifiedTabsByWorktree: state.unifiedTabsByWorktree,
    openFiles: state.openFiles
  }
  const next: Record<string, string> = {}
  let count = 0
  let changed = false
  for (const id in state.workingDocuments) {
    const document = state.workingDocuments[id as WorkingDocumentId]
    if (!document.isDirty || document.content === undefined) {
      continue
    }
    for (const fileId of openFileIdsOfWorkingDocument(state, document.id)) {
      next[fileId] = document.content
      count += 1
      changed ||= unsavedText[fileId] !== document.content
    }
  }
  if (changed || count !== Object.keys(unsavedText).length) {
    unsavedText = count === 0 ? NO_UNSAVED_TEXT : next
  }
  return unsavedText
}
export function getEditorClosePlan(
  state: WorkingDocumentViewState,
  tabIds: readonly string[]
): { tabIds: readonly string[]; dirtyDocumentIds: readonly WorkingDocumentId[] } {
  const { tabIdsByFileId } = tabFileIndexOf(state.unifiedTabsByWorktree)
  const closingTabs = new Set<string>()
  for (const requestedTabId of tabIds) {
    for (const tabId of tabIdsByFileId.get(requestedTabId) ?? [requestedTabId]) {
      closingTabs.add(tabId)
    }
  }
  // A file retained under its own id (its tab was not drawn yet) closes with its last tab.
  for (const viewId in state.workingDocumentIdsByTab) {
    const fileTabIds = tabIdsByFileId.get(viewId)
    if (fileTabIds?.every((tabId) => closingTabs.has(tabId))) {
      closingTabs.add(viewId)
    }
  }
  const documentIds = new Set<WorkingDocumentId>()
  for (const tabId of closingTabs) {
    for (const id of state.workingDocumentIdsByTab[tabId] ?? []) {
      documentIds.add(id)
    }
  }
  const dirtyDocumentIds = [...documentIds].filter(
    (id) =>
      state.workingDocuments[id]?.isDirty === true &&
      Object.entries(state.workingDocumentIdsByTab).every(
        ([tabId, ids]) => !ids.includes(id) || closingTabs.has(tabId)
      )
  )
  return { tabIds: [...closingTabs], dirtyDocumentIds }
}

/** `openFiles` with per-file dirty/preview badges from working documents (content only). Returns the
 *  same array when no badge changed so keystrokes don't re-render every `openFiles` subscriber. */
export function openFilesWithDirtyBadges(
  state: Pick<AppState, 'openFiles' | 'workingDocumentIdsByTab' | 'unifiedTabsByWorktree'>,
  workingDocuments: AppState['workingDocuments'],
  workingDocumentIdsByTab: AppState['workingDocumentIdsByTab'] = state.workingDocumentIdsByTab
): OpenFile[] {
  const dirtyByTab = new Map<string, boolean>()
  for (const [tabId, ids] of Object.entries(workingDocumentIdsByTab)) {
    dirtyByTab.set(
      tabId,
      ids.some((id) => workingDocuments[id]?.isDirty === true)
    )
  }
  const { tabIdsByFileId } = tabFileIndexOf(state.unifiedTabsByWorktree)
  let changed = false
  const projected = state.openFiles.map((file) => {
    const dirty =
      dirtyByTab.get(file.id) ??
      tabIdsByFileId.get(file.id)?.some((tabId) => dirtyByTab.get(tabId) === true) ??
      false
    const isPreview = dirty && file.isPreview ? undefined : file.isPreview
    if (file.isDirty === dirty && file.isPreview === isPreview) {
      return file
    }
    changed = true
    return { ...file, isDirty: dirty, isPreview }
  })
  return changed ? projected : state.openFiles
}
