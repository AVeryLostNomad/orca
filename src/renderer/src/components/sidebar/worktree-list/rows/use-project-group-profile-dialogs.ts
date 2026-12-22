import { useCallback, useState } from 'react'
import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { appStoreActions } from '@/store/actions'
import type { ExecutionHostId } from '../../../../../../shared/execution-host/execution-host'
import { getProjectGroupExecutionHostId } from '../../../../../../shared/project/groups/project-group-host-identity'
import type { ProjectGroup } from '../../../../../../shared/project/groups/project-group-types'
import type { RepoIcon } from '../../../../../../shared/repository/appearance/repo-icon'

type ProjectGroupTarget = { groupId: string; hostId?: ExecutionHostId }

function findTargetGroup(
  projectGroups: readonly ProjectGroup[],
  target: ProjectGroupTarget | null
): ProjectGroup | null {
  return target
    ? (projectGroups.find(
        (group) =>
          group.id === target.groupId &&
          (!target.hostId || getProjectGroupExecutionHostId(group) === target.hostId)
      ) ?? null)
    : null
}

/** A group's own look and account pins, each edited in a dialog from its header menu. */
export function useProjectGroupProfileDialogs(projectGroups: readonly ProjectGroup[]) {
  const { updateProjectGroup } = appStoreActions
  const [iconDialog, setIconDialog] = useState<ProjectGroupTarget | null>(null)
  const [accountsDialog, setAccountsDialog] = useState<ProjectGroupTarget | null>(null)
  const handleOpenProjectGroupAccounts = useCallback(
    (groupId: string, hostId?: ExecutionHostId) => setAccountsDialog({ groupId, hostId }),
    []
  )
  const handleChangeProjectGroupIcon = useCallback(
    (groupId: string, hostId?: ExecutionHostId) => setIconDialog({ groupId, hostId }),
    []
  )
  const closeAccountsDialog = useCallback(() => setAccountsDialog(null), [])
  const closeIconDialog = useCallback(() => setIconDialog(null), [])
  const handleSaveProjectGroupIcon = useCallback(
    async (
      groupId: string,
      appearance: { icon: RepoIcon | null; color: string | null },
      hostId?: ExecutionHostId
    ) => {
      const saved = await updateProjectGroup(groupId, appearance, { hostId })
      if (!saved) {
        toast.error(
          translate(
            'auto.components.sidebar.WorktreeList.groupAppearanceUpdateFailed',
            'Failed to update group icon and color'
          )
        )
      }
      return saved
    },
    [updateProjectGroup]
  )
  return {
    iconDialogGroup: findTargetGroup(projectGroups, iconDialog),
    iconDialogHostId: iconDialog?.hostId,
    closeIconDialog,
    accountsDialogGroup: findTargetGroup(projectGroups, accountsDialog),
    accountsDialogHostId: accountsDialog?.hostId,
    closeAccountsDialog,
    handleOpenProjectGroupAccounts,
    handleChangeProjectGroupIcon,
    handleSaveProjectGroupIcon
  }
}
