import { createHash } from 'node:crypto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useAppStore } from '@/store/index'
import { makeOpenFile } from '@/store/slices/editor/types/open-file.test-fixture'
import { getWorkingDocumentForFile } from '@/store/slices/editor/working-document-state'
import { loadTestDocument } from '@/store/slices/editor/working-document-drafts.test-fixture'

const writeRuntimeFileBytes = vi.fn()
vi.mock('@/runtime/files/mutations/runtime-file-bytes-write', () => ({
  writeRuntimeFileBytes: (...args: unknown[]) => writeRuntimeFileBytes(...args)
}))

import {
  editorBytesDocument,
  editorBytesEdits,
  holdEditorBytesEdits,
  loadEditorBytes,
  releaseEditorBytesEdits,
  saveEditorBytesDraft,
  setEditorBytesDraft
} from './editor-bytes-documents'

const file = makeOpenFile({
  id: 'book',
  filePath: '/repo/book.xlsx',
  relativePath: 'book.xlsx',
  worktreeId: 'wt'
})
const bookDocument = () => getWorkingDocumentForFile(useAppStore.getState(), 'book')!
const context = { target: { kind: 'local' as const }, worktreeId: 'wt', worktreePath: '/repo' }
const save = () =>
  saveEditorBytesDraft(useAppStore.getState, bookDocument(), file, context, 'user', () => {})
const loaded = new Uint8Array([0x50, 0x4b, 1])
const edited = { bytes: new Uint8Array([0x50, 0x4b, 2, 0xff]), fileType: 'xlsx' }
const hex = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')
const load = (id: string, bytes: Uint8Array<ArrayBuffer>, editsAtRead = editorBytesEdits(id)) =>
  loadEditorBytes(id, { bytes, fileType: 'xlsx' }, hex(bytes), editsAtRead)

beforeEach(() => {
  writeRuntimeFileBytes.mockReset()
  useAppStore.setState({ ...useAppStore.getInitialState(), openFiles: [file] }, true)
  loadTestDocument(useAppStore, 'book')
  load('book', loaded)
})

describe('binary custom editor saves', () => {
  it('saves the edit guarded by the loaded hash, then holds the saved bytes as the baseline', async () => {
    setEditorBytesDraft('book', edited)
    expect(bookDocument().isDirty).toBe(true)
    expect(editorBytesDocument('book')).toBe(edited)
    writeRuntimeFileBytes.mockResolvedValue({ ok: true })
    await expect(save()).resolves.toBe('written')
    expect(writeRuntimeFileBytes).toHaveBeenCalledWith(
      context,
      '/repo/book.xlsx',
      edited.bytes,
      undefined,
      { expectedSha256: hex(loaded), allowMissing: true },
      expect.any(Function)
    )
    expect(bookDocument().isDirty).toBe(false)
    // The next edit is guarded by what was just written.
    setEditorBytesDraft('book', { bytes: new Uint8Array([3]), fileType: 'xlsx' })
    await save()
    expect(writeRuntimeFileBytes.mock.calls[1][4]).toEqual({
      expectedSha256: hex(edited.bytes),
      allowMissing: true
    })
  })

  it('keeps the edit unsaved and reports the outside change when the file moved on', async () => {
    setEditorBytesDraft('book', edited)
    writeRuntimeFileBytes.mockResolvedValue({ ok: false, diskConflict: 'changed' })
    await expect(save()).resolves.toBe('changed')
    expect(bookDocument().isDirty).toBe(true)
    expect(editorBytesDocument('book')).toBe(edited)
  })
})

describe('binary editor views holding unserialized edits', () => {
  it('keeps the tab dirty after a write while a view still holds edits newer than it', async () => {
    const view = Symbol('view')
    setEditorBytesDraft('book', edited)
    holdEditorBytesEdits('book', view)
    writeRuntimeFileBytes.mockResolvedValue({ ok: true })
    await expect(save()).resolves.toBe('written')
    expect(bookDocument().isDirty).toBe(true)
    releaseEditorBytesEdits('book', view)
  })

  it('does not report a save while the only unsaved edits are still unserialized', async () => {
    const view = Symbol('view')
    holdEditorBytesEdits('book', view)
    await expect(save()).resolves.toBe('unserialized')
    expect(writeRuntimeFileBytes).not.toHaveBeenCalled()
    releaseEditorBytesEdits('book', view)
  })
})

describe('binary custom editor views', () => {
  it('keeps an edit guarded by the bytes it started from when a later read lands', async () => {
    setEditorBytesDraft('book', edited)
    const newer = new Uint8Array([9])
    load('book', newer)
    writeRuntimeFileBytes.mockResolvedValue({ ok: true })
    await save()
    expect(writeRuntimeFileBytes.mock.calls[0]?.[4]).toEqual({
      expectedSha256: hex(loaded),
      allowMissing: true
    })
  })
})

describe('binary custom editor tabs', () => {
  it('ignores a read that started before an edit and save it does not include', async () => {
    const editsAtRead = editorBytesEdits('book')
    setEditorBytesDraft('book', edited)
    writeRuntimeFileBytes.mockResolvedValue({ ok: true })
    await save()
    load('book', loaded, editsAtRead)
    expect(editorBytesDocument('book')).toBe(edited)
  })
})
