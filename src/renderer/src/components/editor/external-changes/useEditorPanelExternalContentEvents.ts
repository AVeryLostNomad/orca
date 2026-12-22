import { useEffect, useRef, type Dispatch, type MutableRefObject, type SetStateAction } from 'react'
import { openFileIndex } from '@/store/slices/editor/tabs/workspace-editor-files'
import { useAppStore } from '@/store/index'
import type { OpenFile } from '@/store/slices/editor/types/open-file'
import {
  getEditorExternalFileChangeGeneration,
  getExternalChangeExecutionHostId,
  getOpenFilesForExternalFileChange,
  getWorkingDocumentsForExternalFileChange,
  ORCA_EDITOR_EXTERNAL_FILE_CHANGE_EVENT,
  ORCA_EDITOR_DOCUMENT_SAVED_EVENT,
  type EditorDocumentSavedDetail,
  type EditorPathMutationTarget
} from '../autosave/editor-autosave'
import type { DiffContent, FileContent } from '../loading/editor-panel-content-types'
import { pruneClosedRecordEntries } from '../loading/editor-panel-content-cache'
import { isReloadableSingleFileDiffTab } from '../loading/editor-panel-diff-reload'
import { getEditorGitBaselineScope } from '../view-mode/editor-panel-file-mode'
import { getWorkingDocumentForFile } from '@/store/slices/editor/working-document-state'
import { createEditorWatcherReloadCoalescer } from './editor-watcher-reload-coalescer'

type EditorViewModeByFile = ReturnType<typeof useAppStore.getState>['editorViewMode']

export type EditorPanelContentLoadOptions = {
  force?: boolean
  externalEventGeneration?: number
  /** The active tab's load or its Retry: a user act that may start a stopped WSL distro. */
  wakeWslDistro?: boolean
}

type UseEditorPanelExternalContentEventsParams = {
  activeContentFileIdRef: MutableRefObject<string | null>
  invalidateContent: (fileIds: string[]) => void
  invalidateDiffContent: (fileIds: string[]) => void
  isVisibleRef: MutableRefObject<boolean>
  loadDiffContent: (file: OpenFile | null, options?: EditorPanelContentLoadOptions) => Promise<void>
  loadFileContent: (
    filePath: string,
    id: string,
    worktreeId?: string,
    relativePath?: string,
    options?: EditorPanelContentLoadOptions
  ) => Promise<void>
  openFilesRef: MutableRefObject<OpenFile[]>
  editorViewModeRef: MutableRefObject<EditorViewModeByFile>
  setFileContents: Dispatch<SetStateAction<Record<string, FileContent>>>
  setDiffContents: Dispatch<SetStateAction<Record<string, DiffContent>>>
}

export function useEditorPanelExternalContentEvents({
  activeContentFileIdRef,
  invalidateContent,
  invalidateDiffContent,
  isVisibleRef,
  loadDiffContent,
  loadFileContent,
  openFilesRef,
  editorViewModeRef,
  setFileContents
}: UseEditorPanelExternalContentEventsParams): void {
  useEffect(() => {
    const reloads = createEditorWatcherReloadCoalescer()
    // Queued reloads recheck their tab: skip closed ones and leave hidden ones to their lazy load on reveal.
    const visibleReloadTarget = (fileId: string): OpenFile | 'hidden' | null => {
      const file = openFilesRef.current.find((candidate) => candidate.id === fileId)
      if (!file) {
        return null
      }
      return isVisibleRef.current && file.id === activeContentFileIdRef.current ? file : 'hidden'
    }
    const runContentReload = async (
      fileId: string,
      externalEventGeneration: number
    ): Promise<void> => {
      const target = visibleReloadTarget(fileId)
      if (target === 'hidden' || target?.isDirty) {
        invalidateContent([fileId])
      } else if (target) {
        await loadFileContent(target.filePath, target.id, target.worktreeId, target.relativePath, {
          force: true,
          externalEventGeneration
        })
      }
    }
    const runDiffReload = async (
      fileId: string,
      externalEventGeneration: number
    ): Promise<void> => {
      const target = visibleReloadTarget(fileId)
      if (target === 'hidden') {
        invalidateDiffContent([fileId])
      } else if (target) {
        await loadDiffContent(target, { force: true, externalEventGeneration })
      }
    }
    const handler = (event: Event): void => {
      const detail = (event as CustomEvent<EditorPathMutationTarget>).detail
      if (!detail) {
        return
      }
      const eventGeneration = getEditorExternalFileChangeGeneration(event)
      const invalidatedDiffFileIds: string[] = []
      const invalidatedFileIds: string[] = []
      const state = useAppStore.getState()
      const documentIds = new Set(
        getWorkingDocumentsForExternalFileChange(
          state.workingDocuments,
          detail,
          getExternalChangeExecutionHostId(state, detail.worktreeId)
        ).map((document) => document.id)
      )
      // Why both: staged diffs, logs and paged previews hold no document, and a document's views span workspaces.
      const changedFileIds = new Set(
        getOpenFilesForExternalFileChange(openFilesRef.current, detail).map((file) => file.id)
      )
      const files = openFilesRef.current.filter((file) => {
        const document = getWorkingDocumentForFile(state, file.id)
        return document ? documentIds.has(document.id) : changedFileIds.has(file.id)
      })
      for (const file of files) {
        const isShown = isVisibleRef.current && file.id === activeContentFileIdRef.current
        const hasBaseline = getEditorGitBaselineScope(state, file) !== null
        if (hasBaseline) {
          if (isShown) {
            reloads.run(`diff:${file.id}`, () => runDiffReload(file.id, eventGeneration))
          } else {
            invalidatedDiffFileIds.push(file.id)
          }
        }
        // Preserve unsaved text (#7265); the conflict banner, a save or a later clean reload owns its resolution.
        if (file.isDirty) {
          continue
        }
        if (!isShown) {
          invalidatedFileIds.push(file.id)
          continue
        }
        if (file.mode === 'edit' || file.mode === 'markdown-preview') {
          // External changes must supersede reads started before the write instead of reusing stale dedupe results.
          reloads.run(`content:${file.id}`, () => runContentReload(file.id, eventGeneration))
          if (!hasBaseline && editorViewModeRef.current[file.id] === 'changes') {
            reloads.run(`diff:${file.id}`, () => runDiffReload(file.id, eventGeneration))
          } else if (!hasBaseline) {
            invalidatedDiffFileIds.push(file.id)
          }
        } else if (isReloadableSingleFileDiffTab(file)) {
          reloads.run(`diff:${file.id}`, () => runDiffReload(file.id, eventGeneration))
        }
      }
      if (invalidatedFileIds.length > 0) {
        invalidateContent(invalidatedFileIds)
      }
      if (invalidatedDiffFileIds.length > 0) {
        invalidateDiffContent(invalidatedDiffFileIds)
      }
    }
    window.addEventListener(ORCA_EDITOR_EXTERNAL_FILE_CHANGE_EVENT, handler as EventListener)
    return () => {
      reloads.dispose()
      window.removeEventListener(ORCA_EDITOR_EXTERNAL_FILE_CHANGE_EVENT, handler as EventListener)
    }
  }, [
    activeContentFileIdRef,
    editorViewModeRef,
    invalidateContent,
    invalidateDiffContent,
    isVisibleRef,
    loadDiffContent,
    loadFileContent,
    openFilesRef
  ])

  useEffect(() => {
    const handler = (event: Event): void => {
      const detail = (event as CustomEvent<EditorDocumentSavedDetail>).detail
      if (!detail) {
        return
      }
      const state = useAppStore.getState()
      const files = openFilesRef.current.filter(
        (file) => getWorkingDocumentForFile(state, file.id)?.id === detail.documentId
      )
      if (!files.length) {
        return
      }
      setFileContents((previous) => {
        const next = { ...previous }
        for (const file of files) {
          next[file.id] = { content: detail.content, isBinary: false }
        }
        return next
      })
      invalidateDiffContent(files.map((file) => file.id))
      const active = files.find((file) => file.id === activeContentFileIdRef.current)
      if (active && isVisibleRef.current) {
        void loadDiffContent(active, { force: true })
      }
    }
    window.addEventListener(ORCA_EDITOR_DOCUMENT_SAVED_EVENT, handler as EventListener)
    return () =>
      window.removeEventListener(ORCA_EDITOR_DOCUMENT_SAVED_EVENT, handler as EventListener)
  }, [
    openFilesRef,
    setFileContents,
    invalidateDiffContent,
    activeContentFileIdRef,
    isVisibleRef,
    loadDiffContent
  ])
}

export function usePruneClosedEditorContent(
  openFiles: OpenFile[],
  fileLoadRetryAttemptsRef: MutableRefObject<Record<string, number>>,
  fileReadGenerationRef: MutableRefObject<Record<string, number>>,
  diffReadGenerationRef: MutableRefObject<Record<string, number>>,
  setFileContents: Dispatch<SetStateAction<Record<string, FileContent>>>,
  setDiffContents: Dispatch<SetStateAction<Record<string, DiffContent>>>
): void {
  const previousOpenFileIdsRef = useRef<ReadonlyMap<string, OpenFile> | null>(null)

  useEffect(() => {
    const openIds = openFileIndex(openFiles)
    for (const fileId of Object.keys(fileLoadRetryAttemptsRef.current)) {
      if (!openIds.has(fileId)) {
        delete fileLoadRetryAttemptsRef.current[fileId]
      }
    }
    // Conflict-review IDs can lack tabs; prune generations only when their tab closes.
    for (const fileId of Object.keys(fileReadGenerationRef.current)) {
      if (previousOpenFileIdsRef.current?.has(fileId) && !openIds.has(fileId)) {
        delete fileReadGenerationRef.current[fileId]
      }
    }
    for (const fileId of Object.keys(diffReadGenerationRef.current)) {
      if (previousOpenFileIdsRef.current?.has(fileId) && !openIds.has(fileId)) {
        delete diffReadGenerationRef.current[fileId]
      }
    }
    previousOpenFileIdsRef.current = openIds
    setFileContents((prev) => pruneClosedRecordEntries(prev, openIds))
    setDiffContents((prev) => pruneClosedRecordEntries(prev, openIds))
  }, [
    diffReadGenerationRef,
    fileLoadRetryAttemptsRef,
    fileReadGenerationRef,
    previousOpenFileIdsRef,
    openFiles,
    setDiffContents,
    setFileContents
  ])
}
