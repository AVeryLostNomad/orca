import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { WorkingDocument } from '@/store/slices/editor/working-document'
import {
  getWorkingDocumentsForExternalFileChange,
  ORCA_EDITOR_EXTERNAL_FILE_CHANGE_EVENT,
  requestEditorDocumentSave
} from './editor-autosave'
import { attachEditorAutosaveController } from './editor-autosave-controller'
import {
  __clearSelfWriteRegistryForTests,
  recordSelfWrite
} from '../external-changes/editor-self-write-registry'
import { createEditorStore } from './editor-autosave-controller-test-fixture'
import {
  GUARDED_PATH,
  guardedDocument,
  openGuardedFile,
  stubGuardedDisk
} from '../save/queue/editor-save-guarded-disk-fixture'
import { joinGitFilePath } from '@/lib/path'

vi.mock('@/lib/workspace/ownership/connection-context', () => ({
  getConnectionIdForFile: () => undefined
}))

function makeDocument(
  id: string,
  runtimeEnvironmentId: string | null,
  filePath = '/repo/src/file.ts'
): WorkingDocument {
  return {
    id: id as WorkingDocument['id'],
    target: {
      owner: { executionHostId: 'local', runtimeEnvironmentId },
      filePath,
      worktreeId: 'wt-1',
      relativePath: 'src/file.ts',
      language: 'typescript',
      operationProvenance: {} as WorkingDocument['target']['operationProvenance']
    },
    content: 'draft',
    revision: 1,
    isDirty: true,
    loadState: 'ready',
    writable: true,
    alwaysAutoSave: false
  }
}

describe('external document matching', () => {
  it('keeps equal paths on different owners isolated before conflict handling', () => {
    const local = makeDocument('local', null)
    const remote = makeDocument('remote', 'runtime-1')
    const matches = getWorkingDocumentsForExternalFileChange(
      { [local.id]: local, [remote.id]: remote },
      { worktreeId: 'wt-1', worktreePath: '/repo', relativePath: 'src/file.ts' }
    )
    expect(matches).toEqual([local])
  })

  it('finds the document Source Control opened at the share name of a WSL file', () => {
    const wslRoot = String.raw`\\wsl.localhost\Ubuntu\home\u\repo`
    const shared = makeDocument('shared', null, joinGitFilePath(wslRoot, 'docs/what?.md'))
    const other = makeDocument('other', null, joinGitFilePath(wslRoot, 'docs/what!.md'))
    const matches = getWorkingDocumentsForExternalFileChange(
      { [shared.id]: shared, [other.id]: other },
      { worktreeId: 'wt-1', worktreePath: wslRoot, relativePath: 'docs/what?.md' }
    )
    expect(matches).toEqual([shared])
  })
})

describe('editor autosave changed-on-disk conflict flow', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    __clearSelfWriteRegistryForTests()
  })

  it('does not backstop-mark a dirty document for the echo of its own save', () => {
    stubGuardedDisk({})
    const store = createEditorStore()
    openGuardedFile(store, { baseline: 'orca save', draft: 'typed during save' })
    // Combined-diff notifications bypass watcher echo checks; a fresh self-write stamp identifies the controller’s own save.
    recordSelfWrite(guardedDocument(store, GUARDED_PATH).id, 'orca save')

    const cleanup = attachEditorAutosaveController(store)
    try {
      window.dispatchEvent(
        new CustomEvent(ORCA_EDITOR_EXTERNAL_FILE_CHANGE_EVENT, {
          detail: { worktreeId: 'wt-1', worktreePath: '/repo', relativePath: 'file.ts' }
        })
      )

      const document = guardedDocument(store, GUARDED_PATH)
      expect(document.externalMutation).toBeUndefined()
      expect(document).toMatchObject({ isDirty: true, content: 'typed during save' })
    } finally {
      cleanup()
    }
  })

  // A custom editor's Cmd+S reaches this same explicit save after flushing its frame.
  it('refuses an explicit save while the banner shows, keeping the edits and the disk', async () => {
    const disk = stubGuardedDisk({ [GUARDED_PATH]: 'agent write' })
    const store = createEditorStore()
    openGuardedFile(store, { baseline: 'base', draft: 'user stroke' })
    const documentId = guardedDocument(store, GUARDED_PATH).id
    store.getState().setWorkingDocumentExternalState(documentId, { externalMutation: 'changed' })
    const cleanup = attachEditorAutosaveController(store)
    try {
      await expect(requestEditorDocumentSave({ documentId })).rejects.toThrow('changed on disk')
      expect(disk.files.get(GUARDED_PATH)).toBe('agent write')
      expect(guardedDocument(store, GUARDED_PATH)).toMatchObject({
        isDirty: true,
        content: 'user stroke',
        externalMutation: 'changed'
      })
    } finally {
      cleanup()
    }
  })
})
