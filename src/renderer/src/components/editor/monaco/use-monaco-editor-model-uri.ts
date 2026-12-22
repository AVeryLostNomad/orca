import { useMemo } from 'react'
import { firstOpenFileById } from '@/store/slices/editor/tabs/workspace-editor-files'
import type { WorkingDocumentId } from '@/store/slices/editor/working-document'
import { useAppStore } from '@/store/index'
import { getEditorModelOwnerKey } from '../model-lifetime/identity/editor-model-owner'
import { toEditorModelUri } from '../model-lifetime/identity/editor-model-uri'
import { acquireWorkingDocumentModel } from '../working-document-model'

export function useMonacoEditorModelUri(
  fileId: string,
  filePath: string,
  workingDocumentId: WorkingDocumentId | undefined
): {
  modelUri: string
  modelOwnerKey: string
  /** No open file or working document owns the model, so the editor must dispose it. */
  modelUnowned: boolean
} {
  const unownedModelOwnerKey = useMemo(
    () => JSON.stringify([null, `unresolved:${fileId}`]),
    [fileId]
  )
  const modelOwnerKey = useAppStore((state) => {
    const file = state.openFiles && firstOpenFileById(state.openFiles, fileId)
    return file ? getEditorModelOwnerKey(file, state) : unownedModelOwnerKey
  })
  // Working documents own one shared model; other surfaces use an owner-keyed file model.
  const modelUri = useMemo(
    () =>
      workingDocumentId
        ? acquireWorkingDocumentModel(workingDocumentId).uri.toString()
        : toEditorModelUri(filePath, modelOwnerKey),
    [workingDocumentId, filePath, modelOwnerKey]
  )
  return {
    modelUri,
    modelOwnerKey,
    modelUnowned: workingDocumentId === undefined && modelOwnerKey === unownedModelOwnerKey
  }
}
