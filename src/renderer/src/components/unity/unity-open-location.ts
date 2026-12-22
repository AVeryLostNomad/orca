import { detectLanguage } from '../../../../shared/editor-language/editor-language-detect'
import { useAppStore } from '@/store'
import { scheduleEditorLineReveal } from '@/store/slices/editor/focus/editor-focus-reveal'
import { relativePathInsideRoot } from '../../../../shared/file-access/cross-platform-path'
import { resolveLocalUnityWorkspaceRoot } from './unity-workbench-store'

/** Opens a Unity-reported absolute path in the active local workspace's editor, revealing its line. */
export async function openUnityFileLocation(
  filePath: string,
  line: number | undefined
): Promise<void> {
  const store = useAppStore.getState()
  const worktreeId = store.activeWorktreeId
  const workspaceRoot = resolveLocalUnityWorkspaceRoot(worktreeId)
  if (!worktreeId || !workspaceRoot) {
    return
  }
  const fileId = await store.openFile({
    filePath,
    // Package sources live outside the workspace; their tabs carry the absolute path like quick-open does.
    relativePath: relativePathInsideRoot(workspaceRoot, filePath) ?? filePath,
    worktreeId,
    language: detectLanguage(filePath),
    mode: 'edit'
  })
  if (fileId !== undefined && line !== undefined && line > 0) {
    scheduleEditorLineReveal(useAppStore.getState, filePath, line, 1, fileId)
  }
}
