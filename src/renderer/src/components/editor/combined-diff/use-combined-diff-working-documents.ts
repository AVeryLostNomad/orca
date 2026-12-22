import { useEffect, useMemo, useState } from 'react'
import { useAppStore } from '@/store'
import { useAppStoreFields } from '@/store/use-app-store-keys'
import { appStoreActions } from '@/store/actions'
import { detectLanguage } from '../../../../../shared/editor-language/editor-language-detect'
import { joinGitFilePath } from '@/lib/path'
import type { OpenFile } from '@/store/slices/editor/types/open-file'
import {
  buildWorkingDocumentTarget,
  type WorkingDocumentId
} from '@/store/slices/editor/working-document'
import { isEditableDiffSection, type DiffSection } from '../diff/sections/diff-section-types'
import { loadWorkingDocument } from '../working-document-loader'

const NO_UNSAVED_PATHS: ReadonlySet<string> = new Set()

/** Paths this tab edited whose text is not on disk yet; the review keeps a row for each. */
export function useUnsavedCombinedDiffPaths(file: OpenFile, tabId: string): ReadonlySet<string> {
  const unsavedPaths = useAppStoreFields(
    ['workingDocuments', 'workingDocumentIdsByTab'],
    (state) => {
      let paths = ''
      for (const id of state.workingDocumentIdsByTab[tabId] ?? []) {
        const document = state.workingDocuments[id]
        if (document?.isDirty && document.target.worktreeId === file.worktreeId) {
          paths += `${document.target.relativePath}\0`
        }
      }
      return paths
    }
  )
  return useMemo(
    () => (unsavedPaths === '' ? NO_UNSAVED_PATHS : new Set(unsavedPaths.split('\0').slice(0, -1))),
    [unsavedPaths]
  )
}

/**
 * Combined tabs own retained working-document membership. A row only joins after its text diff
 * has been loaded, so collapsed and virtualized rows never trigger a filesystem read merely by
 * appearing in the tree.
 */
export function useCombinedDiffWorkingDocuments({
  file,
  sections,
  tabId
}: {
  file: OpenFile
  sections: readonly DiffSection[]
  tabId: string
}): Readonly<Record<string, WorkingDocumentId>> {
  const [documentIdsBySectionKey, setDocumentIdsBySectionKey] = useState<
    Readonly<Record<string, WorkingDocumentId>>
  >({})

  useEffect(() => {
    if (file.diffSource !== 'combined-uncommitted' && file.diffSource !== 'combined-all') {
      return
    }

    const admitted: Record<string, WorkingDocumentId> = {}
    const state = useAppStore.getState()
    for (const section of sections) {
      if (
        !isEditableDiffSection(section) ||
        section.error !== undefined ||
        section.diffResult?.kind !== 'text' ||
        section.largeDiffRenderLimit?.limited
      ) {
        continue
      }

      try {
        const target = buildWorkingDocumentTarget(state, {
          ...file,
          filePath: joinGitFilePath(file.filePath, section.path),
          relativePath: section.path,
          language: detectLanguage(section.path)
        })
        const documentId = appStoreActions.retainWorkingDocument(tabId, target)
        admitted[section.key] = documentId
        const document = useAppStore.getState().workingDocuments[documentId]
        if (document?.loadState === 'unloaded') {
          void loadWorkingDocument(documentId).catch(() => undefined)
        }
      } catch {
        // An unresolved or stale owner route must stay read-only; never fall back to local IO.
      }
    }

    if (Object.keys(admitted).length === 0) {
      return
    }
    setDocumentIdsBySectionKey((current) => {
      let changed = false
      const next = { ...current }
      for (const [key, id] of Object.entries(admitted)) {
        if (next[key] !== id) {
          next[key] = id
          changed = true
        }
      }
      return changed ? next : current
    })
  }, [file, sections, tabId])

  return documentIdsBySectionKey
}
