// The sidebar's project-group tree: which groups and projects show, in what order and depth.
// The desktop sidebar and the paired phone both list through this walk.
import type { ProjectGroup } from '../../project/groups/project-group-types'
import type { ProjectSectionEntry, ProjectSectionRepo } from './project-section-grouping'
import type { Repo } from '../../repository/repo-types'
import type { ProjectOrderBy } from '../../ui-chrome/ui-chrome-types'
import { getRepoExecutionHostId } from '../../execution-host/execution-host'
import { getEffectiveProjectGroupManualRank } from '../../project/groups/project-groups'
import {
  createProjectGroupLookup,
  getHostDistinctProjectGroups,
  resolveProjectGroupParents
} from './project-group-membership'
import {
  compareRecentRank,
  createRecentRankLookup,
  withRepoSectionDisplayLabels,
  type ActivityItem
} from './project-section-order'
import { compareRootProjectEntries } from './root-project-order'
import { compareCodePoints, compareSidebarText } from '../sorting/text-order'

type GroupedProjectEntry = ProjectSectionEntry<
  ActivityItem,
  ProjectSectionRepo & Partial<Pick<Repo, 'projectGroupId' | 'projectGroupOrder'>>
>

export type ProjectGroupTreeVisitor<V extends GroupedProjectEntry> = {
  /** Lists a group header; returns whether its contents follow (false when collapsed). */
  group: (group: ProjectGroup, depth: number, count: number) => boolean
  projects: (entries: [string, V][], depth: number) => void
}

export function walkProjectGroupTree<V extends GroupedProjectEntry>(
  args: {
    entries: readonly [string, V][]
    projectGroups: readonly ProjectGroup[]
    /** A group's own folder workspaces; they count toward its header. */
    folderCountOf: (group: ProjectGroup) => number
    hideEmptyGroups?: boolean
    projectOrderBy: ProjectOrderBy
    repoOrder: ReadonlyMap<string, number> | undefined
  },
  visit: ProjectGroupTreeVisitor<V>
): void {
  const { entries, projectGroups, folderCountOf, hideEmptyGroups, projectOrderBy, repoOrder } = args

  const groups = getHostDistinctProjectGroups(projectGroups)
  const lookupGroup = createProjectGroupLookup(groups)
  // Repos stay visible at the root while host project-group metadata is still loading.
  const entriesByGroup = new Map<ProjectGroup | null, [string, V][]>()
  for (const entry of entries) {
    const repo = entry[1].repo
    const group = repo?.projectGroupId
      ? (lookupGroup(repo.projectGroupId, getRepoExecutionHostId(repo)) ?? null)
      : null
    const list = entriesByGroup.get(group)
    if (list) {
      list.push(entry)
    } else {
      entriesByGroup.set(group, [entry])
    }
  }

  const sortRepoEntriesWithinGroup = (list: [string, V][]): [string, V][] => {
    if (projectOrderBy === 'recent') {
      if (list.length < 2) {
        return [...list]
      }
      const getRecentRank = createRecentRankLookup<[string, V]>()
      return [...list].sort((left, right) =>
        compareRecentRank(getRecentRank(left), getRecentRank(right))
      )
    }
    // Use projectGroupOrder with repoOrder fallback so drag midpoint ranks match rendered order.
    return [...list].sort((left, right) => {
      const leftRank = getEffectiveProjectGroupManualRank(left[1].repo, repoOrder)
      const rightRank = getEffectiveProjectGroupManualRank(right[1].repo, repoOrder)
      return leftRank - rightRank
    })
  }

  const parentOf = resolveProjectGroupParents(groups, lookupGroup)
  const childGroupsByParent = new Map<ProjectGroup | null, ProjectGroup[]>()
  for (const [group, parent] of parentOf) {
    const children = childGroupsByParent.get(parent)
    if (children) {
      children.push(group)
    } else {
      childGroupsByParent.set(parent, [group])
    }
  }
  for (const siblings of childGroupsByParent.values()) {
    siblings.sort(
      (left, right) =>
        left.tabOrder - right.tabOrder ||
        compareSidebarText(left.name, right.name) ||
        compareCodePoints(left.executionHostId ?? '', right.executionHostId ?? '') ||
        compareCodePoints(left.id, right.id)
    )
  }

  const subtreeCounts = new Map<ProjectGroup, number>()
  for (const group of groups) {
    const count = (entriesByGroup.get(group)?.length ?? 0) + folderCountOf(group)
    if (count === 0) {
      continue
    }
    for (let holder: ProjectGroup | null = group; holder; holder = parentOf.get(holder) ?? null) {
      subtreeCounts.set(holder, (subtreeCounts.get(holder) ?? 0) + count)
    }
  }
  // A project moved between hosts can leave a same-id copy behind; skip the empty copy (#30045).
  const populatedGroupIds = new Set([...subtreeCounts.keys()].map((group) => group.id))
  const isListed = (group: ProjectGroup): boolean =>
    subtreeCounts.has(group) || !(hideEmptyGroups || populatedGroupIds.has(group.id))

  // Iterative: deep imported trees must not overflow the stack.
  const walkProjectGroup = (root: ProjectGroup): void => {
    const pending: [ProjectGroup, number][] = [[root, 0]]
    while (pending.length > 0) {
      const [group, depth] = pending.pop()!
      if (!isListed(group) || !visit.group(group, depth, subtreeCounts.get(group) ?? 0)) {
        continue
      }
      visit.projects(
        withRepoSectionDisplayLabels(sortRepoEntriesWithinGroup(entriesByGroup.get(group) ?? [])),
        depth + 1
      )
      const children = childGroupsByParent.get(group) ?? []
      for (let index = children.length - 1; index >= 0; index -= 1) {
        pending.push([children[index], depth + 1])
      }
    }
  }

  const rootEntries: ({ projectGroup: ProjectGroup } | { repoEntry: [string, V] })[] = [
    ...(childGroupsByParent.get(null) ?? []).map((projectGroup) => ({ projectGroup })),
    ...withRepoSectionDisplayLabels(sortRepoEntriesWithinGroup(entriesByGroup.get(null) ?? [])).map(
      (repoEntry) => ({ repoEntry })
    )
  ]
  if (projectOrderBy === 'manual') {
    rootEntries.sort((left, right) => {
      const leftEntry =
        'projectGroup' in left
          ? { kind: 'group' as const, group: left.projectGroup }
          : left.repoEntry[1].repo
            ? { kind: 'repo' as const, repo: left.repoEntry[1].repo }
            : null
      const rightEntry =
        'projectGroup' in right
          ? { kind: 'group' as const, group: right.projectGroup }
          : right.repoEntry[1].repo
            ? { kind: 'repo' as const, repo: right.repoEntry[1].repo }
            : null
      return leftEntry && rightEntry
        ? compareRootProjectEntries(leftEntry, rightEntry, repoOrder)
        : 0
    })
  }
  for (const entry of rootEntries) {
    if ('projectGroup' in entry) {
      walkProjectGroup(entry.projectGroup)
    } else {
      visit.projects([entry.repoEntry], 0)
    }
  }
}
