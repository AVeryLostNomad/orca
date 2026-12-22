import { translate } from '@/i18n/i18n'
import { createLocalizedCatalog } from '@/i18n/localized-catalog'
import type { CommandBarPreferences } from '../../../../shared/command-bar-preferences'
import type { SettingsSearchEntry } from './search/settings-search'
import { translateSearchKeyword } from './search/settings-search-keywords'

export type CommandBarSettingRow = SettingsSearchEntry & {
  key: keyof CommandBarPreferences
  group: 'open' | 'search'
}

const k = (id: string, word: string): string[] =>
  translateSearchKeyword(`settings.commandBar.keyword.${id}`, word)

export const getCommandBarSettingRows = createLocalizedCatalog((): CommandBarSettingRow[] => [
  {
    key: 'prioritizeCurrentProject',
    group: 'open',
    title: translate(
      'settings.commandBar.prioritizeCurrentProject.title',
      'Prioritize Current Project'
    ),
    description: translate(
      'settings.commandBar.prioritizeCurrentProject.description',
      "List the active project's quick commands, tabs, and workspaces before other projects."
    ),
    keywords: [...k('project', 'project'), ...k('priority', 'priority'), ...k('current', 'current')]
  },
  {
    key: 'showQuickCommands',
    group: 'open',
    title: translate('settings.commandBar.showQuickCommands.title', 'Quick Commands'),
    description: translate(
      'settings.commandBar.showQuickCommands.description',
      "Show the active project's quick commands at the top, before you type and when they match."
    ),
    keywords: [...k('quickCommands', 'quick commands'), ...k('run', 'run')]
  },
  {
    key: 'showCreateWorktree',
    group: 'search',
    title: translate('settings.commandBar.showCreateWorktree.title', 'Create Workspace Suggestion'),
    description: translate(
      'settings.commandBar.showCreateWorktree.description',
      'Offer to create a new workspace named after what you typed. Pasted issue and PR links still offer it.'
    ),
    keywords: [...k('create', 'create'), ...k('worktree', 'worktree'), ...k('new', 'new')]
  },
  {
    key: 'showRecentTabs',
    group: 'open',
    title: translate('settings.commandBar.showRecentTabs.title', 'Recent Chats & Terminals'),
    description: translate(
      'settings.commandBar.showRecentTabs.description',
      'Show recently used chats, terminals, and tabs when the bar opens.'
    ),
    keywords: [...k('recent', 'recent'), ...k('tabs', 'tabs'), ...k('chats', 'chats')]
  },
  {
    key: 'showRecentWorkspaces',
    group: 'open',
    title: translate('settings.commandBar.showRecentWorkspaces.title', 'Recent Workspaces'),
    description: translate(
      'settings.commandBar.showRecentWorkspaces.description',
      'Show recently used workspaces when the bar opens.'
    ),
    keywords: [...k('recent', 'recent'), ...k('workspaces', 'workspaces')]
  },
  {
    key: 'searchWorkspaces',
    group: 'search',
    title: translate('settings.commandBar.searchWorkspaces.title', 'Workspaces'),
    description: translate(
      'settings.commandBar.searchWorkspaces.description',
      'Match workspaces and worktrees by name, branch, or prompt.'
    ),
    keywords: [...k('workspaces', 'workspaces'), ...k('worktrees', 'worktrees')]
  },
  {
    key: 'searchOpenTabs',
    group: 'search',
    title: translate('settings.commandBar.searchOpenTabs.title', 'Open Tabs'),
    description: translate(
      'settings.commandBar.searchOpenTabs.description',
      'Match open chats, terminals, editors, and browser pages.'
    ),
    keywords: [...k('tabs', 'tabs'), ...k('terminals', 'terminals')]
  },
  {
    key: 'searchProjects',
    group: 'search',
    title: translate('settings.commandBar.searchProjects.title', 'Projects & Groups'),
    description: translate(
      'settings.commandBar.searchProjects.description',
      'Match projects and project groups.'
    ),
    keywords: [...k('projects', 'projects'), ...k('groups', 'groups')]
  },
  {
    key: 'searchActionsAndSettings',
    group: 'search',
    title: translate('settings.commandBar.searchActionsAndSettings.title', 'Actions & Settings'),
    description: translate(
      'settings.commandBar.searchActionsAndSettings.description',
      'Match commands and settings pages.'
    ),
    keywords: [...k('actions', 'actions'), ...k('settings', 'settings')]
  },
  {
    key: 'searchTasks',
    group: 'search',
    title: translate('settings.commandBar.searchTasks.title', 'Tasks'),
    description: translate(
      'settings.commandBar.searchTasks.description',
      'Search issues and pull requests from connected task providers.'
    ),
    keywords: [...k('tasks', 'tasks'), ...k('issues', 'issues')]
  },
  {
    key: 'searchFiles',
    group: 'search',
    title: translate('settings.commandBar.searchFiles.title', 'Files'),
    description: translate(
      'settings.commandBar.searchFiles.description',
      'Match files in the active workspace. Go to File always searches files.'
    ),
    keywords: [...k('files', 'files')]
  }
])

export const getCommandBarPaneSearchEntries = createLocalizedCatalog((): SettingsSearchEntry[] =>
  getCommandBarSettingRows().map(({ title, description, keywords }) => ({
    title,
    description,
    keywords: [
      ...(keywords ?? []),
      ...k('commandBar', 'command bar'),
      ...k('commandPalette', 'command palette')
    ]
  }))
)
