import { useAppStore } from '@/store'
import { workingDocumentViewIdsOfFile } from '@/store/slices/editor/working-document-state'
import {
  buildWorkingDocumentTarget,
  type WorkingDocument,
  type WorkingDocumentId
} from '@/store/slices/editor/working-document'
import type { AppState } from '@/store/types'
import type { OpenFile } from '@/store/slices/editor/types/open-file'
import { getEditorFileReadContext } from '@/lib/editor/file-operations/editor-file-operation-owner'
import { findWorktreeById } from '@/store/github/refresh/worktree-refresh'
import { readRuntimeFileContent } from '@/runtime/files/reads/runtime-file-read-client'
import { editorTabFileAccess } from '@/lib/files/access/local-file-access'
import { getDiskBaselineSignature } from '../../../../shared/file-write/disk-baseline-signature'
import { readEditorCsvFileContent } from './csv/preview/csv-file-content'
import { documentSaveTab } from './editor-document-save-grant'
import { markWorkingDocumentChangedOnDisk } from './external-changes/editor-changed-on-disk-mark'
import { hasRecentSelfWrite } from './external-changes/editor-self-write-registry'
import type { FileContent } from './loading/editor-panel-content-types'
import type { RuntimeFileReadArgs } from '@/runtime/files/runtime-file-client-types'

export type WorkingDocumentLoadOptions = {
  force?: boolean
  externalEventGeneration?: number
  /** The showing tab's resolved route and authority; without it they come from the document's own owner and tab. */
  readArgs?: RuntimeFileReadArgs
  /** Let a large CSV answer as a paged preview, which never becomes an editable document. */
  allowPagedPreview?: boolean
}

/** Editable tabs share one canonical working document per owner/path, retained by every tab of the file. */
export function retainEditableTabDocument(
  state: AppState,
  file: OpenFile
): WorkingDocumentId | undefined {
  // Paged CSV previews hold placeholder data that must never become an editable document.
  if (file.readOnly || file.csvPreviewOnly === true) {
    return undefined
  }
  const memberTabIds = workingDocumentViewIdsOfFile(state, file.id).slice(1)
  return (memberTabIds.length ? memberTabIds : [file.id]).map((tabId) =>
    state.retainWorkingDocument(tabId, buildWorkingDocumentTarget(state, file))
  )[0]
}

const pendingLoads = new Map<
  WorkingDocumentId,
  { document: WorkingDocument; promise: Promise<FileContent>; externalEventGeneration?: number }
>()

/** Resolves the document's current owner; throws when it is no longer the one the document was opened under. */
function documentReadContext(state: AppState, { target }: WorkingDocument) {
  const worktree = findWorktreeById(state, target.worktreeId)
  return getEditorFileReadContext(
    state,
    { ...target, runtimeEnvironmentId: target.owner.runtimeEnvironmentId },
    worktree?.path ?? null
  )
}

function documentReadArgs(state: AppState, document: WorkingDocument): RuntimeFileReadArgs {
  const { target } = document
  const context = documentReadContext(state, document)
  const tab = documentSaveTab(state, document)
  return {
    target: context.target,
    filePath: target.filePath,
    relativePath: target.relativePath,
    worktreeId: target.worktreeId,
    connectionId: context.connectionId,
    expectedExternalSshTargetId: target.externalSshTargetId,
    access: editorTabFileAccess(state, tab),
    terminalArtifactGrantId: tab.terminalArtifactGrantId,
    notebookLimit: true
  }
}

/** The document's file as it is on disk now; the document itself is left alone. */
export async function readWorkingDocumentFromDisk(
  document: WorkingDocument,
  options: Pick<RuntimeFileReadArgs, 'wakeWslDistro'> = {}
): Promise<FileContent> {
  const result = await readRuntimeFileContent({
    ...documentReadArgs(useAppStore.getState(), document),
    ...options
  })
  // An owner that changed during the read makes these bytes another host's.
  documentReadContext(useAppStore.getState(), document)
  return result
}

/** A forced read of an edited document only checks it: disk text other than the edit's base is a conflict. */
function markEditedDocumentChangedOnDisk(started: WorkingDocument, disk: FileContent): void {
  const state = useAppStore.getState()
  const document = state.workingDocuments[started.id]
  if (
    !document?.isDirty ||
    disk.isBinary ||
    disk.csvPreview ||
    document.lastKnownDiskSignature === undefined ||
    // Why: a save that landed during the read moved the baseline past what was read.
    document.lastKnownDiskSignature !== started.lastKnownDiskSignature ||
    document.pendingDiskBaselineVerification ||
    hasRecentSelfWrite(document.id) ||
    getDiskBaselineSignature(disk.content) === document.lastKnownDiskSignature
  ) {
    return
  }
  markWorkingDocumentChangedOnDisk(state, document, { origin: 'live' })
}

export function loadWorkingDocument(
  id: WorkingDocumentId,
  options?: WorkingDocumentLoadOptions
): Promise<FileContent> {
  const state = useAppStore.getState()
  const document = state.workingDocuments[id]
  if (!document) {
    return Promise.reject(new Error('The working document is no longer retained.'))
  }
  if (!options?.force && document.loadState === 'ready' && document.content !== undefined) {
    return Promise.resolve({
      content: document.content,
      isBinary: false,
      ...(document.writable ? {} : { readOnly: true })
    })
  }
  const pending = pendingLoads.get(id)
  if (pending && !options?.force && pending.document.revision === document.revision) {
    return pending.promise
  }
  // Why: the controller and a mounted panel both force-reload on the same external event.
  if (
    pending &&
    options?.externalEventGeneration !== undefined &&
    pending.externalEventGeneration === options.externalEventGeneration
  ) {
    return pending.promise
  }
  const { revision } = document
  const promise: Promise<FileContent> = Promise.resolve().then(async (): Promise<FileContent> => {
    try {
      const readArgs = options?.readArgs ?? documentReadArgs(state, document)
      if (document.loadState !== 'ready') {
        state.setWorkingDocumentLoadState(id, revision, 'loading')
      }
      const result = await readEditorCsvFileContent(readArgs, options?.allowPagedPreview ?? false)
      const current = useAppStore.getState()
      if (pendingLoads.get(id)?.promise !== promise) {
        return result
      }
      if (result.csvPreview) {
        current.setWorkingDocumentLoadState(
          id,
          revision,
          'error',
          'Large CSV files open read-only.'
        )
      } else if (result.isBinary) {
        current.setWorkingDocumentLoadState(
          id,
          revision,
          'error',
          'Binary files cannot be edited as text.'
        )
      } else {
        documentReadContext(current, document)
        current.acceptWorkingDocumentLoad(
          id,
          revision,
          result.content,
          getDiskBaselineSignature(result.content),
          result.readOnly !== true
        )
        markEditedDocumentChangedOnDisk(document, result)
      }
      return result
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      if (pendingLoads.get(id)?.promise === promise) {
        useAppStore.getState().setWorkingDocumentLoadState(id, revision, 'error', message)
      }
      throw error
    } finally {
      if (pendingLoads.get(id)?.promise === promise) {
        pendingLoads.delete(id)
      }
    }
  })
  pendingLoads.set(id, {
    document,
    promise,
    externalEventGeneration: options?.externalEventGeneration
  })
  return promise
}

/** Takes another loader's fresh disk read: a clean document that disagrees missed its watch event. */
export function reloadWorkingDocumentIfDiskDiffers(
  id: WorkingDocumentId,
  diskContent: string,
  /** Set when `diskContent` was decoded from another encoding, so only this compares with the document's read. */
  utf8DiskSignature?: string
): void {
  const document = useAppStore.getState().workingDocuments[id]
  if (
    !document ||
    document.isDirty ||
    document.loadState !== 'ready' ||
    (utf8DiskSignature === undefined
      ? document.content === diskContent
      : document.lastKnownDiskSignature === utf8DiskSignature)
  ) {
    return
  }
  // Load failures are recorded on the document itself.
  void loadWorkingDocument(id, { force: true }).catch(() => {})
}
