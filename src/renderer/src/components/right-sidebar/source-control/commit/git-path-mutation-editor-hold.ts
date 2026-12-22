import {
  getExternalChangeExecutionHostId,
  getWorkingDocumentsForExternalFileChange,
  holdDocumentAutosave,
  notifyEditorExternalFileChange,
  type EditorPathMutationTarget
} from '@/components/editor/autosave/editor-autosave'
import { useAppStore } from '@/store'
import type { WorkingDocument } from '@/store/slices/editor/working-document'
import type { RuntimeClientTarget } from '../../../../../../shared/remote-runtime/host-catalog/runtime-client-target'

export type GitPathMutationEditorScope = {
  worktreeId: string
  worktreePath: string
  repoTarget: RuntimeClientTarget | null
}

/** Every open document of this physical file on its host, whichever workspace shows it. */
export function workingDocumentsForGitPath(target: EditorPathMutationTarget): WorkingDocument[] {
  const state = useAppStore.getState()
  return getWorkingDocumentsForExternalFileChange(
    state.workingDocuments,
    target,
    getExternalChangeExecutionHostId(state, target.worktreeId)
  )
}

/**
 * Lands pending autosaves and holds autosave for every path while Git runs, so Git sees what the
 * editor shows and a delayed write cannot recreate a discarded edit; then reloads every held path.
 */
export async function runGitPathMutationWithEditorsHeld<T>(
  { worktreeId, worktreePath, repoTarget }: GitPathMutationEditorScope,
  filePaths: readonly string[],
  mutate: () => Promise<T>
): Promise<T> {
  const runtimeEnvironmentId = repoTarget?.kind === 'environment' ? repoTarget.environmentId : null
  const editorTarget = { worktreeId, worktreePath, runtimeEnvironmentId }
  const documentIds = new Set(
    filePaths.flatMap((relativePath) =>
      workingDocumentsForGitPath({ ...editorTarget, relativePath }).map((document) => document.id)
    )
  )
  const quiesced = await Promise.allSettled([...documentIds].map(holdDocumentAutosave))
  const releases = quiesced.flatMap((result) =>
    result.status === 'fulfilled' ? [result.value] : []
  )
  try {
    // If any document cannot quiesce, skip Git entirely; finally releases the holds already acquired.
    const failed = quiesced.find((result) => result.status === 'rejected')
    if (failed) {
      throw failed.reason
    }
    const result = await mutate()
    // Unchanged paths are safe to notify: the external-change handler keeps dirty buffers.
    for (const relativePath of filePaths) {
      notifyEditorExternalFileChange({ ...editorTarget, relativePath })
    }
    return result
  } finally {
    for (const release of releases) {
      release()
    }
  }
}
