import { useEffect, useLayoutEffect, useRef } from 'react'
import { create } from 'zustand'
import { useAppStore } from '@/store/index'
import { useWorkingDocumentForFile } from '@/store/slices/editor/use-working-document-for-file'
import { getDiskBaselineSignature } from '../../../../../shared/file-write/disk-baseline-signature'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../../shared/execution-host/execution-host'
import type { WorkingDocument } from '@/store/slices/editor/working-document'
import {
  getWorkingDocumentForFile,
  openFileIdsOfWorkingDocument
} from '@/store/slices/editor/working-document-state'
import { readWorkingDocumentFromDisk } from '../working-document-loader'
import type { CustomEditorHost } from './plugin-custom-editor-host-types'

/**
 * A write to the file on disk while a custom editor tab holds unsaved edits, merged by the editor
 * instead of Orca's banner. Deliberately narrow, the banner on any doubt: one mounted editor view
 * of a local file with no other tab on its document, a session that merges, a known ancestor, and an
 * acknowledged merge. Only then is the disk snapshot that merge used stamped as the baseline.
 */

type OutsideMergeState = {
  /** Mounted merging editor views per tab; the merge runs only with exactly one. */
  views: Record<string, number>
  /** A merge in flight per tab: the banner stays hidden until it settles. */
  busy: Record<string, true>
  /** The disk text the tab's unsaved edits started from: recorded while the tab is clean and
   *  after each acknowledged merge, with its signature to match the tab's disk baseline. */
  ancestors: Record<string, { text: string; signature: string }>
}

export const useCustomEditorOutsideMergeStore = create<OutsideMergeState>()(() => ({
  views: {},
  busy: {},
  ancestors: {}
}))

const patch = <K extends keyof OutsideMergeState>(
  key: K,
  fileId: string,
  value: OutsideMergeState[K][string] | undefined
): void =>
  useCustomEditorOutsideMergeStore.setState((state) => {
    const next = { ...state[key] }
    if (value === undefined) {
      delete next[fileId]
    } else {
      next[fileId] = value
    }
    return { [key]: next }
  })

/** A merging editor view of the tab mounted (+1) or went away (-1). */
export function countCustomEditorMergingView(fileId: string, delta: 1 | -1): void {
  const count = (useCustomEditorOutsideMergeStore.getState().views[fileId] ?? 0) + delta
  patch('views', fileId, count > 0 ? count : undefined)
}

export function recordCustomEditorAncestor(fileId: string, text: string): void {
  patch('ancestors', fileId, { text, signature: getDiskBaselineSignature(text) })
}

/** True while the editor is taking a disk change itself, so Orca's banner stays hidden. */
export function useCustomEditorMerging(fileId: string): boolean {
  return useCustomEditorOutsideMergeStore((state) => state.busy[fileId] === true)
}

/** The tab may merge: one merging view, a local file, no other tab sharing its document, and an
 *  ancestor that is exactly the disk the document's baseline names. */
function mergeAncestor(fileId: string, document: WorkingDocument): string | null {
  const state = useAppStore.getState()
  const merge = useCustomEditorOutsideMergeStore.getState()
  const ancestor = merge.ancestors[fileId]
  const { owner, externalSshTargetId } = document.target
  const local =
    owner.runtimeEnvironmentId === null &&
    owner.executionHostId === LOCAL_EXECUTION_HOST_ID &&
    !externalSshTargetId
  return merge.views[fileId] === 1 &&
    local &&
    openFileIdsOfWorkingDocument(state, document.id).length === 1 &&
    ancestor &&
    document.lastKnownDiskSignature === ancestor.signature
    ? ancestor.text
    : null
}

const liveDocument = (fileId: string): WorkingDocument | undefined =>
  getWorkingDocumentForFile(useAppStore.getState(), fileId)

/** Reads the file as it is on disk now; null when it cannot be read as text. */
async function readDiskText(fileId: string): Promise<string | null> {
  const document = liveDocument(fileId)
  const result = document ? await readWorkingDocumentFromDisk(document) : null
  return !result || result.isBinary ? null : result.content
}

/**
 * One merge of the disk as it is now. On acknowledgement, stamps that exact disk snapshot as the
 * baseline and its text as the new ancestor; if the disk moved on meanwhile, marks the tab changed
 * again so the next round merges the newer write. Anything else leaves the conflict for the banner.
 */
export async function mergeOutsideChangeIntoEditor(
  fileId: string,
  host: Pick<CustomEditorHost, 'mergeOutsideChange'>,
  readDisk: (fileId: string) => Promise<string | null> = readDiskText
): Promise<boolean> {
  const document = liveDocument(fileId)
  const ancestor = document ? mergeAncestor(fileId, document) : null
  if (!document || ancestor === null || document.externalMutation !== 'changed') {
    return false
  }
  patch('busy', fileId, true)
  try {
    const disk = await readDisk(fileId).catch(() => null)
    const merged = disk === null ? null : await host.mergeOutsideChange(disk, ancestor)
    const live = liveDocument(fileId)
    if (disk === null || merged === null || live?.externalMutation !== 'changed') {
      return false
    }
    const state = useAppStore.getState()
    state.setWorkingDocumentDiskBaseline(live.id, getDiskBaselineSignature(disk))
    state.setWorkingDocumentExternalState(live.id, { externalMutation: undefined })
    recordCustomEditorAncestor(fileId, disk)
    // Why: the merged text may be exactly the disk's, which its dirty state now compares to.
    if (live.content !== undefined) {
      state.setWorkingDocumentContent(live.id, live.content)
    }
    // A write that landed after the snapshot is not merged yet: put the conflict back for it.
    const now = await readDisk(fileId).catch(() => null)
    const settled = liveDocument(fileId)
    if (now !== disk && settled?.isDirty) {
      useAppStore
        .getState()
        .setWorkingDocumentExternalState(settled.id, { externalMutation: 'changed' })
    }
    return true
  } finally {
    patch('busy', fileId, undefined)
  }
}

/** Keeps the ancestor current and runs a merge each time the tab's file changes on disk. */
export function useCustomEditorOutsideMerge(
  fileId: string | undefined,
  host: Pick<CustomEditorHost, 'mergeOutsideChange'>,
  /** The tab's buffer; recorded as the ancestor whenever the tab is clean (disk equals it). */
  content: string
): void {
  const contentRef = useRef(content)
  useLayoutEffect(() => {
    contentRef.current = content
  })
  const clean = useWorkingDocumentForFile(fileId, (document) => document?.isDirty === false)
  const changed = useWorkingDocumentForFile(
    fileId,
    (document) => document?.externalMutation === 'changed'
  )
  useEffect(() => {
    if (fileId !== undefined && clean) {
      recordCustomEditorAncestor(fileId, contentRef.current)
    }
  }, [fileId, clean, content])
  useEffect(() => {
    if (fileId !== undefined && changed) {
      void mergeOutsideChangeIntoEditor(fileId, host)
    }
  }, [fileId, changed, host])
}
