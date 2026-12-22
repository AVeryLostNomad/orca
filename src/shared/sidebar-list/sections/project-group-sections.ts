import type { OccurrenceSectionPath } from '../lineage/worktree-occurrence-plan'
import type { RenderableFolderWorkspace } from '../folders/folder-workspace-lanes'
import type { ProjectGroup } from '../../project/groups/project-group-types'
import type { ProjectOrderBy } from '../../ui-chrome/ui-chrome-types'
import { getProjectGroupHeaderKey } from './group-keys'
import { appendOrderedGroups } from './group-sections'
import type { SectionAppendContext } from './group-sections'
import type { OrderedGroupEntry } from './worktree-group-entry'
import { appendWorktreeRows } from './row-builders'
import { getFolderLaneSectionKey } from '../folders/folder-workspace-occurrences'
import { walkProjectGroupTree } from './project-group-tree'
import type { ExecutionHostId } from '../../execution-host/execution-host'
import { getProjectGroupHostIdentity } from '../../project/groups/project-group-host-identity'
import {
  createProjectGroupLookup,
  getHostDistinctProjectGroups,
  resolveProjectGroupParents
} from './project-group-membership'

export function appendProjectGroupSections(
  ctx: SectionAppendContext,
  args: {
    orderedGroups: OrderedGroupEntry[]
    projectGroups: readonly ProjectGroup[]
    folderWorkspaces: readonly RenderableFolderWorkspace[]
    hideEmptyGroups: boolean
    projectOrderBy: ProjectOrderBy
    repoOrder: Map<string, number> | undefined
  }
): void {
  const { result, collapsedGroups } = ctx
  // Folder membership is already resolved above grouping; only count here (#15362).
  const folderCountByGroupIdentity = new Map<string, number>()
  for (const pair of args.folderWorkspaces) {
    // A group-wide workspace alone does not keep a filtered-out group listed.
    if (args.hideEmptyGroups && pair.isGroupWide) {
      continue
    }
    const identity = getProjectGroupHostIdentity(pair.projectGroup)
    folderCountByGroupIdentity.set(identity, (folderCountByGroupIdentity.get(identity) ?? 0) + 1)
  }
  walkProjectGroupTree(
    {
      entries: args.orderedGroups,
      projectGroups: args.projectGroups,
      folderCountOf: (group) =>
        folderCountByGroupIdentity.get(getProjectGroupHostIdentity(group)) ?? 0,
      hideEmptyGroups: args.hideEmptyGroups,
      projectOrderBy: args.projectOrderBy,
      repoOrder: args.repoOrder
    },
    {
      group: (projectGroup, depth, count) => {
        const key = getProjectGroupHeaderKey(projectGroup)
        result.push({
          type: 'header',
          key,
          label: projectGroup.name,
          count,
          icon: { kind: 'project' },
          projectGroup,
          projectGroupDepth: depth
        })
        if (collapsedGroups.has(key)) {
          return false
        }
        // The group's folders, with whatever is nested under them, precede its projects.
        appendWorktreeRows(result, ctx.repoOf, ctx.occurrencePlan, {
          collapsedGroups,
          groupDepth: depth + 1,
          sectionKey: getFolderLaneSectionKey(getProjectGroupHostIdentity(projectGroup)),
          hostContextLabelByWorktreeIdentity: ctx.mixedWorktreeHostContextLabels,
          folderPairByIdentity: ctx.folderPairByIdentity
        })
        return true
      },
      projects: (entries, depth) => appendOrderedGroups(ctx, entries, depth)
    }
  )
}

/** The same group parents used by section emission, including missing-parent roots. */
export function getProjectGroupOccurrencePaths(projectGroups: readonly ProjectGroup[]) {
  const groups = getHostDistinctProjectGroups(projectGroups)
  const lookupGroup = createProjectGroupLookup(groups)
  const parentOf = resolveProjectGroupParents(groups, lookupGroup)
  const paths = new Map<ProjectGroup, OccurrenceSectionPath>()
  for (const group of groups) {
    const pending: ProjectGroup[] = []
    let current: ProjectGroup | null = group
    while (current && !paths.has(current)) {
      pending.push(current)
      current = parentOf.get(current) ?? null
    }
    let parent = current ? paths.get(current) : undefined
    for (let index = pending.length - 1; index >= 0; index -= 1) {
      const path: OccurrenceSectionPath = { key: getProjectGroupHeaderKey(pending[index]), parent }
      paths.set(pending[index], path)
      parent = path
    }
  }
  return (groupId: string, hostId: ExecutionHostId): OccurrenceSectionPath | undefined => {
    const group = lookupGroup(groupId, hostId)
    return group && paths.get(group)
  }
}
