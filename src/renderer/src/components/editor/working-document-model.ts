import type { editor } from 'monaco-editor'
import { monaco } from '@/lib/editor/monaco/monaco-setup'
import { useAppStore } from '@/store'
import { subscribeAppStoreKeys } from '@/store/use-app-store-keys'
import type { WorkingDocument, WorkingDocumentId } from '@/store/slices/editor/working-document'
import { applyBufferLineEnding } from './model-lifetime/buffer-text/existing-file-line-ending'
import { syncSharedModelContent } from './model-lifetime/buffer-text/monaco-content-sync'
import { getModelText } from './model-lifetime/buffer-text/monaco-model-file-text'
import {
  beginProgrammaticContentSync,
  endProgrammaticContentSync,
  isProgrammaticContentSyncInFlight
} from './model-lifetime/buffer-text/monaco-programmatic-sync'
import {
  isWorkingDocumentSavePending,
  subscribeWorkingDocumentSaveSettled
} from './save/queue/editor-save-queue'
import { getMonacoModelSnapshot } from '@/lib/monaco-model-snapshot'
import { takeRenamedDocumentLineEnding } from './model-lifetime/identity/editor-model-rename-handoff'
import { workingDocumentModelUri } from './working-document-model-uri'

type RetainedModel = {
  model: editor.ITextModel
  surfaces: Map<string, symbol>
  revision: number
  /** The document's language last given to the model; a plugin may since have set a finer one. */
  language: string
  /** The clean file's own text when the model, which holds one line ending throughout, spells it differently. */
  diskText?: { raw: string; modelText: string }
}

const models = new Map<WorkingDocumentId, RetainedModel>()
let unsubscribeStore: (() => void) | undefined
let unsubscribeSaves: (() => void) | undefined

function mixedEndingDiskText(
  model: editor.ITextModel,
  { content, isDirty }: WorkingDocument
): RetainedModel['diskText'] {
  if (isDirty || content === undefined || (!content.includes('\r') && model.getEOL() === '\n')) {
    return undefined
  }
  const modelText = getModelText(model)
  return modelText === content ? undefined : { raw: content, modelText }
}

/** The model's file text; back at a clean mixed-ending file it is that file's own text, so Undo leaves no edit. */
function documentTextOf({ model, diskText }: RetainedModel): string {
  const text = getModelText(model, getMonacoModelSnapshot(model).content)
  return diskText?.modelText.length === text.length && diskText.modelText === text
    ? diskText.raw
    : text
}

function collectModel(id: WorkingDocumentId, entry: RetainedModel): void {
  const state = useAppStore.getState()
  const document = state.workingDocuments[id]
  if (entry.surfaces.size || document?.isDirty || isWorkingDocumentSavePending(id)) {
    return
  }
  if (Object.values(state.workingDocumentIdsByTab).some((ids) => ids.includes(id))) {
    return
  }
  entry.model.dispose()
}

function forgetModel(id: WorkingDocumentId): void {
  models.delete(id)
  if (!models.size) {
    unsubscribeStore?.()
    unsubscribeStore = undefined
    unsubscribeSaves?.()
    unsubscribeSaves = undefined
  }
}

function synchronizeModels(): void {
  const state = useAppStore.getState()
  for (const [id, entry] of models) {
    const document = state.workingDocuments[id]
    if (!document) {
      // A document readmitted under this id restarts its revisions; its number must not match the old text.
      entry.revision = -1
    }
    if (document && document.revision !== entry.revision && document.content !== undefined) {
      entry.revision = document.revision
      const modelKey = entry.model.uri.toString()
      beginProgrammaticContentSync(modelKey)
      try {
        const editors = monaco.editor
          .getEditors()
          .filter((shown) => shown.getModel() === entry.model)
        syncSharedModelContent(entry.model, editors, document.content, {
          diskText: !document.isDirty
        })
        entry.diskText = mixedEndingDiskText(entry.model, document)
        if (entry.language !== document.target.language) {
          entry.language = document.target.language
          monaco.editor.setModelLanguage(entry.model, document.target.language)
        }
      } finally {
        endProgrammaticContentSync(modelKey)
      }
    }
    collectModel(id, entry)
  }
}

export function acquireWorkingDocumentModel(id: WorkingDocumentId): editor.ITextModel {
  const existing = models.get(id)
  if (existing) {
    return existing.model
  }
  const document = useAppStore.getState().workingDocuments[id]
  if (!document || document.loadState !== 'ready' || document.content === undefined) {
    throw new Error('The working document is not loaded.')
  }
  const model = monaco.editor.createModel(
    document.content,
    document.target.language,
    workingDocumentModelUri(monaco.Uri, id, document.target.filePath)
  )
  const renamedLineEnding = takeRenamedDocumentLineEnding(id)
  if (renamedLineEnding) {
    applyBufferLineEnding(model, renamedLineEnding)
  }
  const modelKey = model.uri.toString()
  const entry: RetainedModel = {
    model,
    surfaces: new Map(),
    revision: document.revision,
    language: document.target.language,
    diskText: mixedEndingDiskText(model, document)
  }
  model.onDidChangeContent(() => {
    if (isProgrammaticContentSyncInFlight(modelKey)) {
      return
    }
    const state = useAppStore.getState()
    const current = state.workingDocuments[id]
    if (!current || !current.writable || current.loadState !== 'ready') {
      return
    }
    const content = documentTextOf(entry)
    if (content === current.content) {
      return
    }
    entry.revision = current.revision + 1
    state.setWorkingDocumentContent(id, content)
  })
  // Why: a parked editor's clean model is released without going through here.
  model.onWillDispose(() => forgetModel(id))
  models.set(id, entry)
  if (!unsubscribeStore) {
    unsubscribeStore = subscribeAppStoreKeys(
      ['workingDocuments', 'workingDocumentIdsByTab'],
      synchronizeModels
    )
  }
  if (!unsubscribeSaves) {
    unsubscribeSaves = subscribeWorkingDocumentSaveSettled((savedId) => {
      const savedModel = models.get(savedId)
      if (savedModel) {
        collectModel(savedId, savedModel)
      }
    })
  }
  return model
}

export function attachWorkingDocumentEditor(id: WorkingDocumentId, surfaceId: string): () => void {
  acquireWorkingDocumentModel(id)
  const entry = models.get(id)!
  const token = Symbol(surfaceId)
  entry.surfaces.set(surfaceId, token)
  return () => {
    if (entry.surfaces.get(surfaceId) !== token) {
      return
    }
    entry.surfaces.delete(surfaceId)
    collectModel(id, entry)
  }
}
