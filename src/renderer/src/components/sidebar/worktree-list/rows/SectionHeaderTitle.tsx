import type React from 'react'
import { cn } from '@/lib/class-names'
import { RepoIconGlyph } from '@/components/repo/repo-icon'
import { RepoMark } from '@/components/repo/RepoMark'
import { RepoForkIndicator } from '@/components/repo/repo-fork-indicator'
import type { FolderWorkspacePathStatus } from '../../../../../../shared/folder-workspaces/folder-workspace-path-status'
import type { ExecutionHostId } from '../../../../../../shared/execution-host/execution-host'
import type { ProjectGroup } from '../../../../../../shared/project/groups/project-group-types'
import type { GroupHeaderRow } from '../../../../../../shared/sidebar-list/row-types'
import { FolderGroupWslBridgeOfflineIndicator } from './FolderGroupWslBridgeOfflineIndicator'
import { FolderPathStatusIndicator } from './FolderPathStatusIndicator'
import { RepoScanUnavailableIndicator } from './RepoScanUnavailableIndicator'
import { ProjectHeaderHostLabel } from './ProjectHeaderHostLabel'
import type { ProjectHeaderHostContext } from './project-header-host-context'
import type { SectionHeaderRowContext } from './section-header-row-context'
import type { getSidebarHeaderVisual } from './header-visuals'
import { resolveProjectHeaderTextColor } from './project-header-color'

function SectionHeaderIcon({
  row,
  headerVisual,
  repoHeaderColor,
  projectGroupColor
}: {
  row: GroupHeaderRow
  headerVisual: ReturnType<typeof getSidebarHeaderVisual>
  repoHeaderColor: string | undefined
  projectGroupColor: string | undefined
}): React.JSX.Element {
  if (row.repo) {
    return repoHeaderColor ? (
      // Same resolved mark as the workspace cards, so auto colors and clash boxes match.
      <RepoMark repo={row.repo} size="md" />
    ) : (
      <RepoIconGlyph repoIcon={row.repo.repoIcon} className="size-4" iconClassName="size-3.5" />
    )
  }
  const projectGroupIcon =
    projectGroupColor !== undefined && row.projectGroup && 'icon' in row.projectGroup
      ? row.projectGroup.icon
      : null
  return projectGroupIcon ? (
    <RepoIconGlyph
      repoIcon={projectGroupIcon}
      color={projectGroupColor}
      className="size-4"
      iconClassName="size-3.5"
    />
  ) : (
    <headerVisual.icon className="size-3" />
  )
}

export function SectionHeaderTitle({
  row,
  label,
  headerVisual,
  titleTone,
  titleAccessory,
  hostContext,
  repoHeaderColor,
  projectGroupColor,
  projectGroupPathStatus,
  folderBackedProjectGroup,
  projectGroupHostId,
  onDeleteProjectGroup,
  isRepoHeader,
  isPinnedHeader
}: {
  row: GroupHeaderRow
  label: string
  headerVisual: ReturnType<typeof getSidebarHeaderVisual>
  titleTone: string
  titleAccessory: React.ReactNode
  hostContext: ProjectHeaderHostContext | undefined
  repoHeaderColor: string | undefined
  projectGroupColor: string | undefined
  projectGroupPathStatus: FolderWorkspacePathStatus | null
  folderBackedProjectGroup: ProjectGroup | null
  projectGroupHostId: ExecutionHostId | undefined
  onDeleteProjectGroup: SectionHeaderRowContext['onDeleteProjectGroup']
  isRepoHeader: boolean
  isPinnedHeader: boolean
}): React.JSX.Element {
  const titleColor = resolveProjectHeaderTextColor(row.repo ? repoHeaderColor : projectGroupColor)
  return (
    <>
      {isPinnedHeader ? null : (
        <div
          className={cn(
            'flex size-4 shrink-0 items-center justify-center rounded-[4px]',
            row.repo && repoHeaderColor
              ? 'text-muted-foreground'
              : projectGroupColor
                ? undefined
                : headerVisual.tone
          )}
          style={projectGroupColor ? { color: projectGroupColor } : undefined}
        >
          <SectionHeaderIcon
            row={row}
            headerVisual={headerVisual}
            repoHeaderColor={repoHeaderColor}
            projectGroupColor={projectGroupColor}
          />
        </div>
      )}

      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-1.5">
          <div
            className={cn('min-w-0 truncate text-[13px] leading-4', titleTone)}
            style={titleColor ? { color: titleColor } : undefined}
          >
            {label}
          </div>
          {titleAccessory}
          {hostContext ? <ProjectHeaderHostLabel context={hostContext} /> : null}
          <RepoForkIndicator upstream={row.repo?.upstream} />
          <FolderPathStatusIndicator status={projectGroupPathStatus} />
          <FolderGroupWslBridgeOfflineIndicator
            group={folderBackedProjectGroup}
            label={label}
            hostId={projectGroupHostId}
            onDelete={onDeleteProjectGroup}
          />
          {isRepoHeader ? (
            <RepoScanUnavailableIndicator repo={row.repo!} headerHostId={row.hostId} />
          ) : null}
        </div>
      </div>
    </>
  )
}
