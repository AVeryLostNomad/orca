import type { editor } from 'monaco-editor'
import type { EditorLineEnding } from '../../../../../../shared/editor/saving/editor-end-of-line'
import { adoptDiskLineEnding } from './disk-line-ending'
import { changedLinesEdits, lineRange } from './monaco-changed-lines-edits'
import {
  adoptFileByteOrderMark,
  extendsModelText,
  getModelText,
  resetModelText
} from './monaco-model-file-text'

export type MonacoContentSyncMode = 'undoable' | 'read-only-live-tail'
/** Mount-only: a stale retained model's undo entries describe text that no longer exists. */
type MonacoMountSyncMode = MonacoContentSyncMode | 'reset-history'
type MonacoContentSyncOptions = {
  /** The text is the file as read from disk (a clean tab's), so the model takes its line ending. */
  diskText?: boolean
}

/** A CR or LF that is not half of a CRLF pair; global, so `exec` callers set `lastIndex` first. */
export const LONE_LINE_BREAK_RE = /\r(?!\n)|(?<!\r)\n/g

/** `content` as a model with ending `eol` holds it: Monaco breaks lines at CR, LF and CRLF alike. */
export function toModelLineEnding(content: string, eol: EditorLineEnding): string {
  return content.replace(eol === '\r\n' ? LONE_LINE_BREAK_RE : /\r\n?/g, eol)
}

export function normalizeToModelEol(
  content: string,
  model: editor.ITextModel,
  currentContent: string
): string {
  const eol = model.getEOL()
  // Compare normalized EOLs because Monaco cannot retain the filesystem’s raw line endings.
  if ((eol === '\n' && !content.includes('\r')) || content === currentContent) {
    return content
  }
  return toModelLineEnding(content, eol === '\r\n' ? '\r\n' : '\n')
}

/** A model without line breaks takes the ending of incoming text that has them, as a fresh load would. */
function adoptIncomingLineEnding(model: editor.ITextModel, content: string): void {
  const firstBreak = content.search(/\r\n|\n|\r/)
  if (firstBreak === -1 || model.getLineCount() > 1) {
    return
  }
  const eol = content.startsWith('\r\n', firstBreak) ? '\r\n' : '\n'
  if (model.getEOL() !== eol) {
    // Literal EndOfLineSequence values (LF = 0, CRLF = 1) keep this free of the Monaco runtime.
    model.setEOL(eol === '\r\n' ? 1 : 0)
  }
}

/** The model's text and `content` in the model's ending, which disk text first sets to the file's. */
function modelAndIncomingText(
  model: editor.ITextModel,
  content: string,
  currentContent: string,
  diskText: boolean
): [current: string, incoming: string] {
  adoptIncomingLineEnding(model, content)
  const incoming = normalizeToModelEol(content, model, currentContent)
  // Disk text already in the model's ending, the usual reload, needs no count of its breaks.
  if (!diskText || incoming === content || !adoptDiskLineEnding(model, content)) {
    return [currentContent, incoming]
  }
  const current = getModelText(model)
  return [current, normalizeToModelEol(content, model, current)]
}

/** What a sync touches besides the model: undo grouping and the scroll and cursor of whoever shows it. */
type ContentSyncHost = {
  pushUndoStop: () => void
  keepViewState: (run: () => void) => void
}

function editorSyncHost(editorInstance: editor.IStandaloneCodeEditor): ContentSyncHost {
  return {
    pushUndoStop: () => {
      editorInstance.pushUndoStop()
    },
    keepViewState: (run) => {
      const viewState = editorInstance.saveViewState()
      run()
      if (viewState) {
        editorInstance.restoreViewState(viewState)
      }
    }
  }
}

/** A shared model syncs once for every editor showing it. */
function modelSyncHost(
  model: editor.ITextModel,
  editors: readonly editor.ICodeEditor[]
): ContentSyncHost {
  return {
    pushUndoStop: () => model.pushStackElement(),
    keepViewState: (run) => {
      const viewStates = editors.map((shown) => shown.saveViewState())
      run()
      editors.forEach((shown, index) => {
        const viewState = viewStates[index]
        if (viewState) {
          shown.restoreViewState(viewState)
        }
      })
    }
  }
}

function applyModelEdits(
  host: ContentSyncHost,
  model: editor.ITextModel,
  edits: editor.IIdentifiedSingleEditOperation[],
  mode: MonacoContentSyncMode,
  withUndoStops: boolean
): void {
  if (mode === 'read-only-live-tail') {
    // Machine-owned live tails need no undo; recording them retains another growing log copy.
    model.applyEdits(edits)
    return
  }
  if (withUndoStops) {
    host.pushUndoStop()
  }
  // Typing Enter leaves its auto-indent pending a trim that the next pushed edit would apply, so a
  // sync that leaves that line alone would no longer match the synced text. An empty non-undo
  // edit drops the pending trim without a content event, version bump or undo entry.
  model.applyEdits([])
  model.pushEditOperations([], edits, () => null)
  if (withUndoStops) {
    host.pushUndoStop()
  }
}

function replaceModelContent(
  host: ContentSyncHost,
  model: editor.ITextModel,
  currentContent: string,
  content: string,
  mode: MonacoMountSyncMode,
  withUndoStops: boolean
): void {
  if (currentContent === content) {
    return
  }
  if (mode === 'reset-history') {
    // setValue drops undo entries that describe replaced text, but re-detects the EOL from it.
    resetModelText(model, content)
    return
  }
  const edits = changedLinesEdits(model, adoptFileByteOrderMark(model, content))
  const apply = (): void => applyModelEdits(host, model, edits, mode, withUndoStops)
  if (mode === 'undoable') {
    host.keepViewState(apply)
  } else {
    apply()
  }
}

/** Reconcile retained models on remount: the React wrapper skips its initial value sync, hiding intervening external writes. */
export function syncContentOnMount(
  editorInstance: editor.IStandaloneCodeEditor,
  content: string,
  mode: MonacoMountSyncMode = 'undoable',
  currentContentSnapshot?: string,
  { diskText = false }: MonacoContentSyncOptions = {}
): boolean {
  const model = editorInstance.getModel()
  if (!model) {
    return false
  }
  const [modelContent, normalizedContent] = modelAndIncomingText(
    model,
    content,
    currentContentSnapshot ?? getModelText(model),
    diskText
  )
  if (modelContent === normalizedContent) {
    return false
  }
  // Avoid an undo stop on mount that would let Undo restore pre-remount text; a disk ending switch
  // is still its own step.
  replaceModelContent(
    editorSyncHost(editorInstance),
    model,
    modelContent,
    normalizedContent,
    mode,
    false
  )
  return true
}

/** Sync mounted prop updates; callers filter their own emitted-content echoes first. */
export function syncContentUpdate(
  editorInstance: editor.IStandaloneCodeEditor,
  content: string,
  mode: MonacoContentSyncMode = 'undoable',
  { diskText = false }: MonacoContentSyncOptions = {}
): void {
  const model = editorInstance.getModel()
  if (!model) {
    return
  }
  syncTextModel(editorSyncHost(editorInstance), model, content, mode, diskText)
}

/** Syncs a model several editors may show; `editors` keep their scroll and cursors. */
export function syncSharedModelContent(
  model: editor.ITextModel,
  editors: readonly editor.ICodeEditor[],
  content: string,
  { diskText = false }: MonacoContentSyncOptions = {}
): void {
  syncTextModel(modelSyncHost(model, editors), model, content, 'undoable', diskText)
}

function syncTextModel(
  host: ContentSyncHost,
  model: editor.ITextModel,
  content: string,
  mode: MonacoContentSyncMode,
  diskText: boolean
): void {
  const [currentContent, normalizedContent] = modelAndIncomingText(
    model,
    content,
    getModelText(model),
    diskText
  )
  if (currentContent.length === normalizedContent.length) {
    replaceModelContent(host, model, currentContent, normalizedContent, mode, true)
    return
  }
  if (extendsModelText(currentContent, normalizedContent)) {
    // Append in place to preserve viewport, selection, find and tokenization state above the new text.
    const fullRange = model.getFullModelRange()
    applyModelEdits(
      host,
      model,
      [
        {
          range: lineRange(
            fullRange.endLineNumber,
            fullRange.endColumn,
            fullRange.endLineNumber,
            fullRange.endColumn
          ),
          text: normalizedContent.slice(currentContent.length)
        }
      ],
      mode,
      true
    )
    return
  }
  replaceModelContent(host, model, currentContent, normalizedContent, mode, true)
}
