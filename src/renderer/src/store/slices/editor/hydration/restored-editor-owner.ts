import type { EditorGet, EditorSet } from '../types/editor-set-get'
import type { EditorSlice } from '../types/editor-slice'
import type { RestoredEditorOwnerResult } from '../types/restored-editor-owner'
import { buildRestoredEditorOwnerTransition } from './restored-editor-owner-transition'
import { reparentRestoredEditorThroughLayoutOwner } from '../tabs/restored-editor-move-through-layout-owner'
import { getWorkingDocumentForFile } from '../working-document-state'

export function createRestoredEditorOwner(
  set: EditorSet,
  get: EditorGet
): Pick<EditorSlice, 'setRestoredEditorOwnerMigrationPending' | 'reparentRestoredEditorFileOwner'> {
  return {
    setRestoredEditorOwnerMigrationPending: (fileId, pending) => {
      let changed = false
      set((s) => {
        const document = getWorkingDocumentForFile(s, fileId)
        const next = pending || undefined
        if (!document || document.pendingOwnerMigration === next) {
          return s
        }
        changed = true
        return {
          workingDocuments: {
            ...s.workingDocuments,
            [document.id]: { ...document, pendingOwnerMigration: next }
          }
        }
      })
      return changed
    },

    reparentRestoredEditorFileOwner: (args) => {
      let result: RestoredEditorOwnerResult = { ok: false, reason: 'stale' }
      const projectReparent = buildRestoredEditorOwnerTransition(args, (next) => {
        result = next
      })
      const initialSource = get().openFiles.find((file) => file.id === args.fileId)
      const activatesTargetWorkspace = Boolean(
        initialSource &&
        get().activeWorktreeId === initialSource.worktreeId &&
        get().activeFileId === initialSource.id
      )
      const moveHere = (): void => {
        if (activatesTargetWorkspace) {
          get().setActiveWorktree(args.targetWorktreeId, args.targetExecutionHostId, {
            stateTransition: projectReparent
          })
        } else {
          set((state) => projectReparent(state).patch)
        }
      }
      // Main moves the tabs and its frame rekeys the content.
      const sent = reparentRestoredEditorThroughLayoutOwner(
        set,
        get,
        args,
        activatesTargetWorkspace,
        moveHere
      )
      if (sent) {
        return sent
      }
      moveHere()
      return result
    }
  }
}
