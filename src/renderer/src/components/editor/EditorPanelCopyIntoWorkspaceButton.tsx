import { useState } from 'react'
import { FolderInput } from 'lucide-react'
import { toast } from 'sonner'
import { useAppStore } from '@/store'
import { useWorktreeById } from '@/store/workspaces/selection/use-selected-worktree'
import type { OpenFile } from '@/store/slices/editor/types/open-file'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import { detectLanguage } from '../../../../shared/editor-language/editor-language-detect'
import { getConnectionId } from '@/lib/workspace/ownership/connection-context'
import {
  isPathInsideWorktree,
  toWorktreeRelativePath
} from '../../../../shared/terminal/links/terminal-links'
import { captureWorktreeSshMutationExpectation } from '@/runtime/hosts/ssh/ssh-mutation-expectation'
import { getEditorFileDropOperationContext } from '@/lib/external-file-open'
import { importExternalPathsToRuntime } from '@/runtime/files/imports/runtime-file-import-client'
import type { RuntimeFileOperationArgs } from '@/runtime/files/runtime-file-client-types'

/** Copies the file, opens the copy and closes the original; false when that failed. */
async function replaceWithWorkspaceCopy(
  file: OpenFile,
  fileContext: RuntimeFileOperationArgs,
  worktreePath: string
): Promise<boolean> {
  try {
    // Why: the importer never overwrites — a name collision yields a renamed copy.
    const { results } = await importExternalPathsToRuntime(
      fileContext,
      [file.filePath],
      worktreePath
    )
    const result = results[0]
    if (result?.status !== 'imported') {
      return false
    }
    const store = useAppStore.getState()
    store.openFile({
      filePath: result.destPath,
      relativePath: toWorktreeRelativePath(result.destPath, worktreePath) ?? result.destPath,
      worktreeId: file.worktreeId,
      language: detectLanguage(result.destPath),
      mode: 'edit'
    })
    store.closeFile(file.id)
    return true
  } catch {
    return false
  }
}

/**
 * Copies a file that lives outside the workspace root (OS "open with", drops)
 * into the workspace, reopens the copy, and closes the external tab.
 */
export function EditorPanelCopyIntoWorkspaceButton({
  activeFile
}: {
  activeFile: OpenFile
}): React.JSX.Element | null {
  const t = useTranslate()
  const worktreePath = useWorktreeById(activeFile.worktreeId)?.path ?? null
  const [copying, setCopying] = useState(false)

  const isPlainEditableFile =
    activeFile.mode === 'edit' &&
    !activeFile.isUntitled &&
    !activeFile.isScratch &&
    !activeFile.readOnly &&
    !activeFile.checkRunDetails &&
    !activeFile.workspaceNotesOwnerId
  if (
    !isPlainEditableFile ||
    !worktreePath ||
    isPathInsideWorktree(activeFile.filePath, worktreePath)
  ) {
    return null
  }

  const disabled = copying || activeFile.isDirty
  const label = t(
    'auto.components.editor.EditorPanelCopyIntoWorkspaceButton.copy',
    'Copy into workspace'
  )

  const copyIntoWorkspace = async (): Promise<void> => {
    const store = useAppStore.getState()
    let fileContext: RuntimeFileOperationArgs
    try {
      fileContext = {
        ...getEditorFileDropOperationContext(
          store,
          activeFile.worktreeId,
          worktreePath,
          getConnectionId(activeFile.worktreeId) ?? undefined
        ),
        ...captureWorktreeSshMutationExpectation(store, activeFile.worktreeId)
      }
    } catch {
      toast.error(
        t(
          'auto.hooks.useGlobalFileDrop.ownerChanged',
          "Couldn't verify which host owns this workspace. Try again after it reconnects."
        )
      )
      return
    }
    setCopying(true)
    const copied = await replaceWithWorkspaceCopy(activeFile, fileContext, worktreePath)
    setCopying(false)
    if (!copied) {
      toast.error(
        t(
          'auto.components.editor.EditorPanelCopyIntoWorkspaceButton.failed',
          'Could not copy the file into the workspace.'
        )
      )
    }
  }

  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            className="p-1 rounded hover:bg-accent text-muted-foreground hover:text-foreground transition-colors flex-shrink-0 disabled:opacity-50 disabled:hover:bg-transparent disabled:hover:text-muted-foreground"
            onClick={() => void copyIntoWorkspace()}
            aria-label={label}
            disabled={disabled}
          >
            <FolderInput size={14} />
          </button>
        </TooltipTrigger>
        <TooltipContent side="bottom" sideOffset={4}>
          {activeFile.isDirty
            ? t(
                'auto.components.editor.EditorPanelCopyIntoWorkspaceButton.saveFirst',
                'Save the file before copying it into the workspace'
              )
            : label}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}
