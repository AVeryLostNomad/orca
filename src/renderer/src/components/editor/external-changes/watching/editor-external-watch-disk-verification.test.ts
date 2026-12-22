import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getDiskBaselineSignature } from '../../../../../../shared/file-write/disk-baseline-signature'
import type { WorkingDocument, WorkingDocumentId } from '@/store/slices/editor/working-document'
import { testWorkingDocumentTarget } from '@/store/slices/editor/working-document-drafts.test-fixture'
import type { EditorExternalWatchTarget } from './editor-external-watch-targets'

const mocks = vi.hoisted(() => {
  const workingDocuments: Record<string, unknown> = {}
  return {
    workingDocuments,
    readRuntimeFileContent: vi.fn(),
    markWorkingDocumentChangedOnDisk: vi.fn()
  }
})

vi.mock('@/store', () => ({
  useAppStore: {
    getState: () => ({
      workingDocuments: mocks.workingDocuments,
      setWorkingDocumentExternalState: vi.fn()
    })
  }
}))

vi.mock('@/runtime/files/reads/runtime-file-read-client', () => ({
  readRuntimeFileContent: (...args: unknown[]) => mocks.readRuntimeFileContent(...args)
}))

vi.mock('@/components/editor/external-changes/editor-changed-on-disk-mark', () => ({
  markWorkingDocumentChangedOnDisk: (...args: unknown[]) =>
    mocks.markWorkingDocumentChangedOnDisk(...args)
}))

import { scheduleEditorChangedOnDiskMark } from './editor-external-watch-disk-verification'

const target: EditorExternalWatchTarget = {
  worktreeId: 'wt-1',
  worktreePath: '/Users/dev/Dropbox/notes',
  connectionId: undefined,
  runtimeEnvironmentId: null
}

function openDirtyDocument(name: string, baseline: string | undefined): WorkingDocumentId {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test ids only need to be unique strings.
  const id = name as WorkingDocumentId
  const document: WorkingDocument = {
    id,
    target: testWorkingDocumentTarget({
      worktreeId: target.worktreeId,
      filePath: '/Users/dev/Dropbox/notes/todo.md',
      relativePath: 'todo.md',
      language: 'markdown'
    }),
    content: 'my edit\n',
    revision: 1,
    isDirty: true,
    loadState: 'ready',
    writable: true,
    alwaysAutoSave: false,
    lastKnownDiskSignature: baseline === undefined ? undefined : getDiskBaselineSignature(baseline)
  }
  mocks.workingDocuments = { [id]: document }
  return id
}

describe('scheduleEditorChangedOnDiskMark', () => {
  beforeEach(() => {
    mocks.workingDocuments = {}
    mocks.readRuntimeFileContent.mockReset()
    mocks.markWorkingDocumentChangedOnDisk.mockReset()
  })

  it('ignores late metadata/xattr watcher events when disk still matches lastKnownDiskSignature', async () => {
    const id = openDirtyDocument('unchanged', 'saved version\n')
    mocks.readRuntimeFileContent.mockResolvedValue({ content: 'saved version\n', isBinary: false })

    scheduleEditorChangedOnDiskMark(target, [id])
    await vi.waitFor(() => expect(mocks.readRuntimeFileContent).toHaveBeenCalledTimes(1))
    await Promise.resolve()

    expect(mocks.markWorkingDocumentChangedOnDisk).not.toHaveBeenCalled()
  })

  it('marks a dirty document changed on disk when content genuinely diverges', async () => {
    const id = openDirtyDocument('diverged', 'saved version\n')
    mocks.readRuntimeFileContent.mockResolvedValue({
      content: 'edited externally\n',
      isBinary: false
    })

    scheduleEditorChangedOnDiskMark(target, [id])
    await vi.waitFor(() => expect(mocks.markWorkingDocumentChangedOnDisk).toHaveBeenCalledTimes(1))
  })

  it('fails closed when baseline is missing or disk read fails', async () => {
    scheduleEditorChangedOnDiskMark(target, [openDirtyDocument('no-baseline', undefined)])
    expect(mocks.markWorkingDocumentChangedOnDisk).toHaveBeenCalledTimes(1)
    expect(mocks.readRuntimeFileContent).not.toHaveBeenCalled()

    mocks.markWorkingDocumentChangedOnDisk.mockReset()
    mocks.readRuntimeFileContent.mockRejectedValue(new Error('EACCES'))
    scheduleEditorChangedOnDiskMark(target, [openDirtyDocument('unreadable', 'saved version\n')])
    await vi.waitFor(() => expect(mocks.markWorkingDocumentChangedOnDisk).toHaveBeenCalledTimes(1))
  })
})
