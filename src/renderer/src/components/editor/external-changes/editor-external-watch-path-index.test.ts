import { describe, expect, it } from 'vitest'
import type { WorkingDocument, WorkingDocumentId } from '@/store/slices/editor/working-document'
import { testWorkingDocumentTarget } from '@/store/slices/editor/working-document-drafts.test-fixture'
import { makeOpenFile } from '@/store/slices/editor/types/open-file.test-fixture'
import { indexEditorExternalWatchBatchPaths } from './editor-external-watch-path-index'

const root = '/repo'
// One name: precomposed as Git reports it (NFC), and decomposed jamo as APFS stores a Finder-made name (NFD).
const composedName = '노트.md'
const decomposedName = composedName.normalize('NFD')

function documentsOf(
  files: { id: string; filePath?: string; relativePath?: string; isDirty?: boolean }[]
): Record<WorkingDocumentId, WorkingDocument> {
  const documents: Record<WorkingDocumentId, WorkingDocument> = {}
  for (const { id: name, isDirty = false, ...path } of files) {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test ids only need to be unique strings.
    const id = name as WorkingDocumentId
    documents[id] = {
      id,
      target: testWorkingDocumentTarget({
        filePath: `${root}/${composedName}`,
        relativePath: composedName,
        worktreeId: 'wt',
        language: 'markdown',
        ...path
      }),
      content: '',
      revision: 0,
      isDirty,
      loadState: 'ready',
      writable: true,
      alwaysAutoSave: false
    }
  }
  return documents
}

function matchingIds(
  documents: Parameters<typeof documentsOf>[0],
  changedName: string,
  worktreePath = root
): string[] {
  const absolutePath = `${worktreePath}/${changedName}`
  const index = indexEditorExternalWatchBatchPaths(
    { worktreePath, events: [{ kind: 'update', absolutePath }] },
    documentsOf(documents),
    [],
    { worktreeId: 'wt', worktreePath, runtimeEnvironmentId: null }
  )
  return index.changes.flatMap((change) => index.matchingDocumentIds(change))
}

describe('indexEditorExternalWatchBatchPaths', () => {
  it('matches clean composed documents, but not dirty ones, to a decomposed watcher path', () => {
    const files = [{ id: 'clean' }, { id: 'dirty', isDirty: true }]
    expect(matchingIds(files, decomposedName)).toEqual(['clean'])
  })

  it('reports a staged diff of the changed file, which holds no document', () => {
    const index = indexEditorExternalWatchBatchPaths(
      {
        worktreePath: root,
        events: ['a.ts', 'b.ts'].map((name) => ({
          kind: 'update',
          absolutePath: `${root}/${name}`
        }))
      },
      {},
      [
        makeOpenFile({
          id: 'staged',
          filePath: `${root}/a.ts`,
          relativePath: 'a.ts',
          worktreeId: 'wt',
          mode: 'diff',
          diffSource: 'staged'
        })
      ],
      { worktreeId: 'wt', worktreePath: root, runtimeEnvironmentId: null }
    )
    expect(index.changes.map((change) => index.matchesOtherView(change))).toEqual([true, false])
  })

  it('matches a clean decomposed tab to a composed watcher path', () => {
    const files = [
      { id: 'clean', filePath: `${root}/${decomposedName}`, relativePath: decomposedName },
      {
        id: 'dirty',
        filePath: `${root}/${decomposedName}`,
        relativePath: decomposedName,
        isDirty: true
      }
    ]
    expect(matchingIds(files, composedName)).toEqual(['clean'])
  })

  it('matches a clean composed tab when the worktree root itself is decomposed', () => {
    const decomposedRoot = `/${decomposedName}`
    const files = [{ id: 'clean', filePath: `/${composedName}/a.md`, relativePath: 'a.md' }]
    expect(matchingIds(files, 'a.md', decomposedRoot)).toEqual(['clean'])
  })

  it('marks Windows tabs below a deleted folder across case and separator spellings', () => {
    const worktreePath = 'C:\\Repo'
    const index = indexEditorExternalWatchBatchPaths(
      { worktreePath, events: [{ kind: 'delete', absolutePath: 'C:\\Repo\\Dir' }] },
      documentsOf([
        { id: 'inside', filePath: 'c:/repo/dir/sub/x.ts', relativePath: 'dir/sub/x.ts' },
        { id: 'sibling', filePath: 'C:\\Repo\\Dir2\\x.ts', relativePath: 'Dir2/x.ts' }
      ]),
      [],
      { worktreeId: 'wt', worktreePath, runtimeEnvironmentId: null }
    )
    expect(index.documentsBelowDeletedFolders.map(({ documentId }) => documentId)).toEqual([
      'inside'
    ])
  })

  it('marks WSL tabs below a folder deleted under the other UNC host spelling', () => {
    const worktreePath = '\\\\wsl.localhost\\Ubuntu\\home\\u\\repo'
    const index = indexEditorExternalWatchBatchPaths(
      { worktreePath, events: [{ kind: 'delete', absolutePath: `${worktreePath}\\dir` }] },
      documentsOf([
        {
          id: 'inside',
          filePath: '\\\\wsl$\\Ubuntu\\home\\u\\repo\\dir\\sub\\x.ts',
          relativePath: 'dir/sub/x.ts'
        },
        {
          id: 'sibling',
          filePath: '\\\\wsl$\\Ubuntu\\home\\u\\repo\\dir2\\x.ts',
          relativePath: 'dir2/x.ts'
        }
      ]),
      [],
      {
        worktreeId: 'wt',
        worktreePath,
        runtimeEnvironmentId: null,
        allowLocalWindowsWslAliases: true
      }
    )
    expect(index.documentsBelowDeletedFolders.map(({ documentId }) => documentId)).toEqual([
      'inside'
    ])
  })
})
