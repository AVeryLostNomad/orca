import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import type { RemoveWorktreeResult } from '../../../../../../shared/worktree/create-types'

/** The delete went through, but a program Orca could not close still holds the folder. */
export function warnIfFolderLeftBehind(
  removalResult: Pick<RemoveWorktreeResult, 'leftoverFolder'> | undefined
): void {
  const folder = removalResult?.leftoverFolder
  if (!folder) {
    return
  }
  toast.warning(
    translate('workspaceDeletion.leftoverFolderTitle', 'Workspace deleted, but its folder remains'),
    {
      id: `leftover-folder:${folder}`,
      description: translate(
        'workspaceDeletion.leftoverFolderDescription',
        "A program Orca couldn't close is using {{path}}. Close it, then delete the folder.",
        { path: folder }
      ),
      duration: Infinity
    }
  )
}
