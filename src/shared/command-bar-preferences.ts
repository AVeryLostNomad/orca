/** What the Cmd+J command bar lists, and whether the active project's rows lead each section. */
export type CommandBarPreferences = {
  prioritizeCurrentProject: boolean
  showQuickCommands: boolean
  showCreateWorktree: boolean
  showRecentTabs: boolean
  showRecentWorkspaces: boolean
  searchWorkspaces: boolean
  searchOpenTabs: boolean
  searchProjects: boolean
  searchActionsAndSettings: boolean
  searchTasks: boolean
  searchFiles: boolean
}

export type CommandBarSettings = {
  /** Partial so new toggles default on for existing users. */
  commandBar?: Partial<CommandBarPreferences>
}

const COMMAND_BAR_PREFERENCE_KEYS = [
  'prioritizeCurrentProject',
  'showQuickCommands',
  'showCreateWorktree',
  'showRecentTabs',
  'showRecentWorkspaces',
  'searchWorkspaces',
  'searchOpenTabs',
  'searchProjects',
  'searchActionsAndSettings',
  'searchTasks',
  'searchFiles'
] as const satisfies readonly (keyof CommandBarPreferences)[]

export const DEFAULT_COMMAND_BAR_PREFERENCES: CommandBarPreferences = {
  prioritizeCurrentProject: true,
  showQuickCommands: true,
  showCreateWorktree: true,
  showRecentTabs: true,
  showRecentWorkspaces: true,
  searchWorkspaces: true,
  searchOpenTabs: true,
  searchProjects: true,
  searchActionsAndSettings: true,
  searchTasks: true,
  searchFiles: true
}

export function resolveCommandBarPreferences(
  settings: CommandBarSettings | null | undefined
): CommandBarPreferences {
  const stored = settings?.commandBar
  const resolved = { ...DEFAULT_COMMAND_BAR_PREFERENCES }
  for (const key of COMMAND_BAR_PREFERENCE_KEYS) {
    const value = stored?.[key]
    if (typeof value === 'boolean') {
      resolved[key] = value
    }
  }
  return resolved
}

/** Stable partition: rows from the active project first, original order kept within each half. */
export function partitionCurrentProjectFirst<T>(
  items: readonly T[],
  isCurrentProject: (item: T) => boolean
): T[] {
  const current: T[] = []
  const rest: T[] = []
  for (const item of items) {
    ;(isCurrentProject(item) ? current : rest).push(item)
  }
  return current.length === 0 || rest.length === 0 ? [...items] : [...current, ...rest]
}

/** Typed results: lift the active project only within runs of equal match quality, so better matches elsewhere still win. */
export function prioritizeCurrentProjectWithinQuality<T>(
  items: readonly T[],
  qualityOf: (item: T) => unknown,
  isCurrentProject: (item: T) => boolean
): T[] {
  const result: T[] = []
  let runStart = 0
  for (let index = 1; index <= items.length; index++) {
    if (index === items.length || qualityOf(items[index]) !== qualityOf(items[runStart])) {
      result.push(...partitionCurrentProjectFirst(items.slice(runStart, index), isCurrentProject))
      runStart = index
    }
  }
  return result
}
