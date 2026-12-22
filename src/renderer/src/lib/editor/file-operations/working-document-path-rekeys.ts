import { basename } from '@/lib/path'
import {
  isOpenFileOnMoveOwner,
  type EditorMoveOwner
} from '@/lib/editor/file-operations/open-editor-move-owner'
import type { WorkingDocumentPathRekey } from '@/store/slices/editor/types/open-file-path-rekey'
import type { AppState } from '@/store/types'
import { detectLanguage } from '../../../../../shared/editor-language/editor-language-detect'
import { isPathInsideOrEqual } from '../../../../../shared/file-access/cross-platform-path'

type MovedFile = { filePath: string; relativePath: string; worktreeId: string }

/** Moves for documents under `fromPath` that no rekeyed tab already carries along. */
export function buildWorkingDocumentPathRekeys({
  state,
  fromPath,
  owner,
  rekeyedPaths,
  updatedPathOf,
  relativeOf
}: {
  state: AppState
  fromPath: string
  owner: EditorMoveOwner
  rekeyedPaths: ReadonlySet<string>
  updatedPathOf: (file: MovedFile) => string
  relativeOf: (file: MovedFile) => string
}): WorkingDocumentPathRekey[] {
  const documentRekeys: WorkingDocumentPathRekey[] = []
  for (const document of Object.values(state.workingDocuments)) {
    if (
      !isPathInsideOrEqual(fromPath, document.target.filePath) ||
      !isOpenFileOnMoveOwner(
        state,
        {
          worktreeId: document.target.worktreeId,
          runtimeEnvironmentId: document.target.owner.runtimeEnvironmentId,
          externalSshTargetId: document.target.externalSshTargetId,
          operationProvenance: document.target.operationProvenance
        },
        owner
      ) ||
      rekeyedPaths.has(document.target.filePath)
    ) {
      continue
    }
    const newFilePath = updatedPathOf(document.target)
    documentRekeys.push({
      documentId: document.id,
      oldFilePath: document.target.filePath,
      newFilePath,
      newRelativePath: relativeOf(document.target),
      newLanguage: detectLanguage(basename(newFilePath))
    })
  }
  return documentRekeys
}
