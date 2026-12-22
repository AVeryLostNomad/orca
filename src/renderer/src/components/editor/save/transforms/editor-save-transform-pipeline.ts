import type { WorkingDocument } from '@/store/slices/editor/working-document'
import type { RuntimeFileOperationArgs } from '@/runtime/files/runtime-file-client-types'
import type { AppStoreApi } from '../queue/editor-save-queue-contract'
import type { EditorSaveTrigger } from '../../editor-save-refusal'
import { editorFormatOnSave } from './editor-format-on-save'
import { editorSavePluginHook } from './editor-save-plugin-hook'

/** The text a save writes once formatters and plugins ran, or null when none applies, so the caller adds no await. */
export function editorSaveTransform(
  store: AppStoreApi,
  document: WorkingDocument,
  context: RuntimeFileOperationArgs,
  trigger: EditorSaveTrigger,
  text: string,
  assertStillQueued: () => void
): Promise<string> | null {
  const formatted = editorFormatOnSave(store, document, context, trigger, text, assertStillQueued)
  const hook = (content: string) => editorSavePluginHook(store, document, trigger, content)
  return formatted ? formatted.then((content) => hook(content) ?? content) : hook(text)
}
