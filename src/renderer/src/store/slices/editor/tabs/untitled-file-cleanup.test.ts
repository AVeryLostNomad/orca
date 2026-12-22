import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  installRuntimeFileClientEnvironment,
  runtimeEnvironmentCall
} from '@/runtime/files/runtime-file-client-test-harness'
import { replaceRuntimeEnvironmentRevisions } from '@/runtime/rpc/environment-revisions/runtime-environment-revision'
import { createEditorStore } from '../editor-slice-test-harness'
import type { OpenFile } from '../types/open-file'
import {
  deleteUntouchedUntitledFile,
  shouldDeleteScratchFileOnClose,
  shouldDeleteUntouchedUntitledFile
} from './untitled-file-cleanup'

installRuntimeFileClientEnvironment()
afterEach(() => {
  replaceRuntimeEnvironmentRevisions([])
  vi.unstubAllGlobals()
})

it.each(['unchanged', 'replaced'])(
  'cleans up only the machine owning the placeholder before the mutation import (%s)',
  async (pairing) => {
    const host = { id: 'server', createdAt: 1, pairingRevision: 7 }
    replaceRuntimeEnvironmentRevisions([host])
    const store = createEditorStore()
    const requests: [string, number | undefined][] = []
    runtimeEnvironmentCall.mockImplementation(({ method, expectedEnvironmentPairingRevision }) => {
      requests.push([method, expectedEnvironmentPairingRevision])
      return { ok: true, result: { size: 0 } }
    })

    deleteUntouchedUntitledFile(store.getState, {
      id: '/repo/untitled.md',
      filePath: '/repo/untitled.md',
      relativePath: 'untitled.md',
      worktreeId: 'wt-1',
      runtimeEnvironmentId: host.id,
      language: 'markdown',
      mode: 'edit',
      isDirty: false,
      isUntitled: true
    })
    if (pairing === 'replaced') {
      replaceRuntimeEnvironmentRevisions([{ ...host, pairingRevision: 8 }], {
        retired: [host.id],
        sameHost: []
      })
    }
    await vi.dynamicImportSettled()
    expect(requests).toEqual(
      pairing === 'unchanged'
        ? [
            ['files.stat', 7],
            ['files.delete', 7]
          ]
        : []
    )
  }
)

function makeFile(overrides: Partial<OpenFile>): OpenFile {
  return {
    id: '/tmp/scratch.txt',
    filePath: '/tmp/scratch.txt',
    relativePath: 'scratch.txt',
    worktreeId: 'wt-1',
    language: 'plaintext',
    isDirty: false,
    mode: 'edit',
    ...overrides
  }
}

describe('shouldDeleteScratchFileOnClose', () => {
  it('deletes scratch files even when dirty', () => {
    expect(shouldDeleteScratchFileOnClose(makeFile({ isScratch: true, isDirty: true }))).toBe(true)
    expect(shouldDeleteScratchFileOnClose(makeFile({ isScratch: true }))).toBe(true)
  })

  it('never deletes non-scratch files', () => {
    expect(shouldDeleteScratchFileOnClose(makeFile({}))).toBe(false)
    expect(shouldDeleteScratchFileOnClose(undefined)).toBe(false)
  })

  it('ignores non-edit modes', () => {
    expect(
      shouldDeleteScratchFileOnClose(makeFile({ isScratch: true, mode: 'markdown-preview' }))
    ).toBe(false)
  })
})

describe('shouldDeleteUntouchedUntitledFile', () => {
  it('still requires untouched untitled state', () => {
    expect(shouldDeleteUntouchedUntitledFile(makeFile({ isUntitled: true }), false)).toBe(true)
    expect(
      shouldDeleteUntouchedUntitledFile(makeFile({ isUntitled: true, isDirty: true }), false)
    ).toBe(false)
    expect(shouldDeleteUntouchedUntitledFile(makeFile({ isUntitled: true }), true)).toBe(false)
  })
})
