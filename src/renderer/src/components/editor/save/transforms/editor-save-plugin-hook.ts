import { translate } from '@/i18n/i18n'
import { usePluginPanelsStore } from '@/store/plugins/catalog/plugin-contribution-catalog'
import type { AppStoreApi } from '../queue/editor-save-queue-contract'
import type { WorkingDocument } from '@/store/slices/editor/working-document'
import type { EditorSaveTrigger } from '../../editor-save-refusal'
import { adoptEditorSaveText } from './editor-save-text-transform'
import type { PluginHostListEntry } from '../../../../../../shared/plugins/plugin-list-entry'

const SAVE_HOOK = 'editor.save.before'
// Why errored too: an approved guard whose worker crashed may deny on error; main decides.
const HOOKING_STATUSES: ReadonlySet<PluginHostListEntry['status']> = new Set([
  'running',
  'restarting',
  'idle',
  'errored'
])

/** A plugin refused this save; the message names it and its reason. */
export class EditorSaveDeniedByPluginError extends Error {
  constructor(
    readonly pluginKey: string,
    readonly reason: string
  ) {
    super(
      translate(
        'auto.components.editor.editor.save.deniedByPlugin',
        'The plugin {{plugin}} refused this save: {{reason}}',
        { plugin: pluginKey, reason }
      )
    )
    this.name = 'EditorSaveDeniedByPluginError'
  }
}

/** Synchronous, so a save with no plugin listing the hook takes no extra await. */
export function editorSaveHookWanted(): boolean {
  return (
    typeof window.api?.plugins?.editorSaveHook === 'function' &&
    usePluginPanelsStore
      .getState()
      .plugins.some(
        (plugin) => HOOKING_STATUSES.has(plugin.status) && plugin.hooks?.includes(SAVE_HOOK)
      )
  )
}

/**
 * Runs `editor.save.before` on the text about to be written and returns what to write instead.
 * Throws EditorSaveDeniedByPluginError on a deny. When the buffer still holds the text the hook
 * saw, it takes the hook's text too, so the save leaves it clean; edits made meanwhile stay dirty.
 */
export async function applyEditorSavePluginHook(
  store: AppStoreApi,
  document: WorkingDocument,
  text: string
): Promise<string> {
  const run = window.api?.plugins?.editorSaveHook
  if (!run) {
    return text
  }
  const { target } = document
  const decision = await run({
    workspaceId: target.worktreeId || null,
    path: target.relativePath || target.filePath,
    ...(target.language ? { languageId: target.language } : {}),
    text
  })
  if (decision.kind === 'deny') {
    throw new EditorSaveDeniedByPluginError(decision.pluginKey, decision.reason)
  }
  return adoptEditorSaveText(store, document.id, text, decision.text ?? text)
}

/** The hook for a save the person asked for, or null (no plugin listens, or an autosave or
 *  restart save) so the caller adds no await. Autosave is left alone: a format-on-save mod would
 *  rewrite text under the cursor. */
export function editorSavePluginHook(
  store: AppStoreApi,
  document: WorkingDocument,
  trigger: EditorSaveTrigger,
  text: string
): Promise<string> | null {
  return (trigger === 'user' || trigger === 'overwrite' || trigger === 'convert') &&
    editorSaveHookWanted()
    ? applyEditorSavePluginHook(store, document, text)
    : null
}
