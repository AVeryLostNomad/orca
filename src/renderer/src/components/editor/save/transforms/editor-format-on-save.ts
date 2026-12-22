import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import {
  getRelativePathInsideWorktree,
  withSshMutationExpectation
} from '@/runtime/files/runtime-file-routing'
import { toRuntimeWorktreeSelector } from '@/runtime/rpc/targets/runtime-worktree-selector'
import { assertRemoteWriteFitsOneRequest } from '@/runtime/files/mutations/runtime-file-mutation-client'
import type { RuntimeFileOperationArgs } from '@/runtime/files/runtime-file-client-types'
import type { WorkingDocument } from '@/store/slices/editor/working-document'
import type { EditorFormatResult } from '../../../../../../shared/editor/formatting/editor-formatter'
import type { AppStoreApi } from '../queue/editor-save-queue-contract'
import type { EditorSaveTrigger } from '../../editor-save-refusal'
import { adoptEditorSaveText } from './editor-save-text-transform'

export function editorFormatOnSave(
  store: AppStoreApi,
  document: WorkingDocument,
  context: RuntimeFileOperationArgs,
  trigger: EditorSaveTrigger,
  text: string,
  assertCurrent: () => void
): Promise<string> | null {
  const worktreeId = context.worktreeId
  if (
    store.getState().settings?.editorFormatOnSave !== true ||
    trigger === 'restart' ||
    !worktreeId
  ) {
    return null
  }
  const relativePath = getRelativePathInsideWorktree(context.worktreePath, document.target.filePath)
  if (relativePath === null) {
    return null
  }
  return (async () => {
    let result: EditorFormatResult
    try {
      if (context.target.kind === 'environment') {
        assertRemoteWriteFitsOneRequest(text)
      }
      result = await callRuntimeRpc<EditorFormatResult>(
        context.target,
        'files.formatText',
        withSshMutationExpectation(context, {
          worktree: toRuntimeWorktreeSelector(worktreeId),
          relativePath,
          content: text
        }),
        {
          timeoutMs: 15_000,
          expectedEnvironmentPairingRevision: context.expectedEnvironmentPairingRevision,
          beforeSend: assertCurrent
        }
      )
    } catch (error) {
      assertCurrent()
      toast.error(
        translate(
          'components.editor.formatOnSave.failed',
          'Could not format {{file}}. Saving without formatting: {{reason}}',
          {
            file: document.target.relativePath,
            reason: error instanceof Error ? error.message : String(error)
          }
        ),
        { id: `format-on-save:${document.id}` }
      )
      return text
    }
    assertCurrent()
    return result.kind === 'formatted'
      ? adoptEditorSaveText(store, document.id, text, result.text, assertCurrent)
      : text
  })()
}
