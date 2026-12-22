import {
  resolveCommandBarPreferences,
  type CommandBarSettings
} from '../../../../shared/command-bar-preferences'
import { isCmdJTaskSearchQuery } from './task-search-results'

/** The user keeps tasks in the command bar, and the query is one to search them with. */
export function isCommandBarTaskSearch(
  settings: CommandBarSettings | null | undefined,
  query: string
): boolean {
  return resolveCommandBarPreferences(settings).searchTasks && isCmdJTaskSearchQuery(query)
}
