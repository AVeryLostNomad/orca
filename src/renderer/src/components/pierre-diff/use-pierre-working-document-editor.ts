import { useCallback } from 'react'
import { Editor, type EditorOptions } from '@pierre/diffs/edit'
import type { EditorFactory } from '@pierre/diffs/react'
import type { editor, IDisposable } from 'monaco-editor'
import { monaco } from '@/lib/editor/monaco/monaco-setup'
import {
  acquireWorkingDocumentModel,
  attachWorkingDocumentEditor
} from '../editor/working-document-model'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import type { WorkingDocumentId } from '@/store/slices/editor/working-document'
import type { PierreDiffAnnotationData } from './pierre-diff-comment-annotations'

const PIERRE_HISTORY_MAX_ENTRIES = 1
let nextSurfaceId = 0

type PierreEditorOptions = EditorOptions<'file-diff', PierreDiffAnnotationData, undefined>

function endPosition(text: string): { line: number; character: number } {
  let line = 0
  let lastLineStart = 0
  for (let index = text.indexOf('\n'); index !== -1; index = text.indexOf('\n', index + 1)) {
    line++
    lastLineStart = index + 1
  }
  return { line, character: text.length - lastLineStart }
}

// Monaco owns input/history; this adapter keeps Pierre's hunk geometry live.
class WorkingDocumentPierreEditor extends Editor<'file-diff', PierreDiffAnnotationData> {
  private readonly documentId: WorkingDocumentId
  private readonly surfaceId: string
  private model: editor.ITextModel | undefined
  private detachSurface: (() => void) | undefined
  private modelSubscription: IDisposable | undefined
  private applyingModelText = false

  constructor(documentId: WorkingDocumentId, options: PierreEditorOptions) {
    const { onAttach, onChange, ...editorOptions } = options
    super('file-diff', {
      ...editorOptions,
      historyMaxEntries: PIERRE_HISTORY_MAX_ENTRIES,
      searchPanel: 'host'
    })
    this.documentId = documentId
    this.surfaceId = `pierre-working-document:${++nextSurfaceId}`
    this.setOptions({
      onAttach: (editor, fileDiff) => {
        this.attachModel()
        onAttach?.(editor, fileDiff)
      },
      onChange: (event) => {
        onChange?.(event)
        if (!this.applyingModelText) {
          // A comparison computed before the latest keystroke replaced the text; Pierre rejects edits until it returns.
          queueMicrotask(() => this.adoptModelText())
        }
      }
    })
  }

  cleanUp(reason?: 'discard' | 'recycle' | 'complete'): void {
    // A recycled editor keeps its session and gets no second onAttach.
    if (reason !== 'recycle') {
      this.modelSubscription?.dispose()
      this.modelSubscription = undefined
      this.detachSurface?.()
      this.detachSurface = undefined
      this.model = undefined
    }
    super.cleanUp(reason)
  }

  private attachModel(): void {
    if (this.model) {
      return
    }
    const model = acquireWorkingDocumentModel(this.documentId)
    this.model = model
    this.detachSurface = attachWorkingDocumentEditor(this.documentId, this.surfaceId)
    this.modelSubscription = model.onDidChangeContent((event) =>
      this.applyModelEdits(
        event.changes.map((change) => ({
          range: {
            start: {
              line: change.range.startLineNumber - 1,
              character: change.range.startColumn - 1
            },
            end: {
              line: change.range.endLineNumber - 1,
              character: change.range.endColumn - 1
            }
          },
          newText: change.text
        }))
      )
    )
    this.adoptModelText()
  }

  private adoptModelText(): void {
    const { model } = this
    if (!model || model.isDisposed()) {
      return
    }
    // Pierre positions count LF breaks whatever the file uses.
    const current = this.getText().replace(/\r\n?/g, '\n')
    const next = model.getValue(monaco.editor.EndOfLinePreference.LF)
    if (current !== next) {
      this.applyModelEdits([
        { range: { start: { line: 0, character: 0 }, end: endPosition(current) }, newText: next }
      ])
    }
  }

  private applyModelEdits(edits: Parameters<Editor['applyEdits']>[0]): void {
    this.applyingModelText = true
    try {
      this.applyEdits(edits, false)
    } finally {
      this.applyingModelText = false
    }
  }
}

export function usePierreWorkingDocumentEditor({
  workingDocumentId
}: {
  workingDocumentId?: WorkingDocumentId
}): {
  edit: boolean
  createEditor: EditorFactory<PierreDiffAnnotationData, undefined>
} {
  const edit = useAppStoreKey('workingDocuments', (documents) => {
    const document = workingDocumentId ? documents[workingDocumentId] : undefined
    return (
      document?.writable === true &&
      document.loadState === 'ready' &&
      document.content !== undefined
    )
  })

  const createEditor = useCallback(
    (_type: 'file' | 'file-diff', options: PierreEditorOptions) => {
      if (!workingDocumentId) {
        throw new Error('A working document is required to create an editable Pierre diff.')
      }
      return new WorkingDocumentPierreEditor(workingDocumentId, options)
    },
    [workingDocumentId]
  )

  return { edit, createEditor: createEditor as EditorFactory<PierreDiffAnnotationData, undefined> }
}
