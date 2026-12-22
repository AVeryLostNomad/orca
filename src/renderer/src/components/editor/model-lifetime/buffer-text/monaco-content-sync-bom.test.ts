// @vitest-environment happy-dom
import * as monaco from 'monaco-editor/esm/vs/editor/editor.api.js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { stubCanvasMeasureText } from '@/test-support/monaco/canvas-measure-text-stub'
import { needsFinalNewline } from '../../save/transforms/editor-final-newline'
import { byteOrderMarkRichEditing } from '../../markdown/source-scanning/markdown-frontmatter'
import { syncContentOnMount, syncContentUpdate } from './monaco-content-sync'
import { getModelText, replaceModelText } from './monaco-model-file-text'

const BOM = '\uFEFF'
const models: monaco.editor.ITextModel[] = []
const editors: monaco.editor.IStandaloneCodeEditor[] = []

beforeEach(() => {
  stubCanvasMeasureText()
})

afterEach(() => {
  vi.restoreAllMocks()
  editors.splice(0).forEach((editorInstance) => editorInstance.dispose())
  models.splice(0).forEach((model) => model.dispose())
})

/** A real model, created the way the editor library seeds it from file text. */
function openModel(text: string): {
  model: monaco.editor.ITextModel
  host: monaco.editor.IStandaloneCodeEditor
} {
  const model = monaco.editor.createModel(text, 'plaintext')
  models.push(model)
  const host = monaco.editor.create(document.createElement('div'), { model })
  editors.push(host)
  return { model, host }
}

function typeAt(model: monaco.editor.ITextModel, line: number, column: number, text: string) {
  const range = new monaco.Range(line, column, line, column)
  model.pushEditOperations([], [{ range, text }], () => null)
}

describe('a file that starts with a UTF-8 BOM', () => {
  const onDisk = `${BOM}alpha\nbeta\n`

  it.each([
    ['mount', syncContentOnMount],
    ['update', syncContentUpdate]
  ] as const)('keeps the BOM first when typing at line 1 after %s sync', (_path, sync) => {
    const { model, host } = openModel(onDisk)
    sync(host, onDisk)
    typeAt(model, 1, 1, 'Z')
    expect(getModelText(model)).toBe(`${BOM}Zalpha\nbeta\n`)
    expect(model.getValue()).toBe('Zalpha\nbeta\n')
  })

  it('treats an echo of the emitted text as unchanged, keeping undo', () => {
    const { model, host } = openModel(onDisk)
    typeAt(model, 1, 1, 'Z')
    const version = model.getVersionId()
    syncContentUpdate(host, getModelText(model))
    expect(model.getVersionId()).toBe(version)
    expect(model.canUndo()).toBe(true)
  })

  it('applies external writes without moving the BOM into the text', () => {
    const { model, host } = openModel(onDisk)
    syncContentUpdate(host, `${BOM}gamma\nbeta\n`)
    syncContentUpdate(host, `${BOM}gamma\nbeta\ndelta\n`)
    expect(getModelText(model)).toBe(`${BOM}gamma\nbeta\ndelta\n`)
    expect(model.getValue()).toBe('gamma\nbeta\ndelta\n')
  })

  it.each([
    ['drops', onDisk, 'alpha\nbeta\ngamma\n'],
    ['adds', 'alpha\nbeta\n', `${BOM}alpha\nbeta\ngamma\n`]
  ])('keeps undo when an external write %s the BOM', (_change, before, after) => {
    const { model, host } = openModel(before)
    syncContentUpdate(host, after)
    expect(getModelText(model)).toBe(after)
    expect(model.getValue()).toBe('alpha\nbeta\ngamma\n')
    expect(model.canUndo()).toBe(true)
    model.undo()
    expect(model.getValue()).toBe('alpha\nbeta\n')
  })

  it.each([
    ['drops', onDisk, 'alpha\nbeta\n'],
    ['adds', 'alpha\nbeta\n', onDisk]
  ])('leaves the text alone when an external write only %s the BOM', (_change, before, after) => {
    const { model, host } = openModel(before)
    const version = model.getVersionId()
    syncContentUpdate(host, after)
    expect(getModelText(model)).toBe(after)
    expect(model.getVersionId()).toBe(version)
  })

  it('keeps the BOM and undo when a rich markdown edit lands at the start', () => {
    const { model } = openModel(onDisk)
    const richEditing = byteOrderMarkRichEditing(onDisk)
    // The rich editor edits the text after the BOM, so typing at its start lands after it.
    expect(richEditing?.body).toBe('alpha\nbeta\n')
    const commit = richEditing?.join('Zalpha\nbeta\n') ?? ''
    replaceModelText(model, commit)
    expect(getModelText(model)).toBe(`${BOM}Zalpha\nbeta\n`)
    expect(model.getValue()).toBe('Zalpha\nbeta\n')
    expect(model.canUndo()).toBe(true)
  })

  it('saves an empty file once all text is deleted', () => {
    const { model } = openModel(onDisk)
    model.pushEditOperations([], [{ range: model.getFullModelRange(), text: '' }], () => null)
    expect(getModelText(model)).toBe('')
  })

  it.each([
    ['an emptied', onDisk],
    ['a BOM-only', BOM]
  ])('takes no BOM from %s model when a write without one fills it', (_state, before) => {
    const { model, host } = openModel(before)
    model.pushEditOperations([], [{ range: model.getFullModelRange(), text: '' }], () => null)
    syncContentUpdate(host, 'abc\n')
    expect(getModelText(model)).toBe('abc\n')
  })

  it('leaves a file that holds only a BOM unchanged on open', () => {
    const { model, host } = openModel(BOM)
    const version = model.getVersionId()
    syncContentOnMount(host, BOM)
    syncContentUpdate(host, BOM)
    expect(model.getVersionId()).toBe(version)
  })

  it('adds no final newline to a file that holds only a BOM', () => {
    expect(needsFinalNewline(BOM)).toBe(false)
  })
})

describe('a file without a BOM', () => {
  it('keeps a typed U+FEFF at the start when a write replaces the text', () => {
    const { model, host } = openModel('alpha\n')
    typeAt(model, 1, 1, BOM)
    syncContentUpdate(host, `${BOM}gamma\n`)
    expect(getModelText(model)).toBe(`${BOM}gamma\n`)
  })
})
