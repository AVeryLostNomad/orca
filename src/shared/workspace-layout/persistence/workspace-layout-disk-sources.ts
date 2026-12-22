import type {
  BrowserTabLiveState,
  CarriedSessionFields,
  DesktopLayoutView,
  EditorDraft,
  LayoutContentFacts,
  TerminalRowFacts
} from './workspace-layout-beside'
import type { LoadedWorkspaceLayout } from './workspace-layout-load-types'
import type {
  LayoutBrowserTab,
  LayoutClosedTab,
  LayoutContentTab,
  LayoutEditorFile,
  LayoutGroup,
  LayoutLeaf,
  LayoutSleepingRecord,
  LayoutTerminalCreation,
  LayoutTerminalPanes,
  LayoutTerminalTab,
  LegacyLayoutPersistence,
  WorkspaceLayout,
  WorkspaceLayoutModel,
  WorkspaceLayoutRecords
} from '../workspace-layout-model'

export type Prefixed<Prefix extends string, Key> = Key extends string ? `${Prefix}.${Key}` : never
type Inner<Map> = Map extends Record<string, Record<string, infer Value>> ? Value : never

type PartSources = {
  layout:
    | Prefixed<'model', Exclude<keyof WorkspaceLayoutModel, 'workspaces' | 'records' | 'legacy'>>
    | Prefixed<'records', keyof WorkspaceLayoutRecords>
    | Prefixed<'legacy', keyof LegacyLayoutPersistence>
    | Prefixed<
        'workspace',
        Exclude<
          keyof WorkspaceLayout,
          // `editorViews` is in memory only: the view is not saved.
          | 'tabs'
          | 'groups'
          | 'editorFiles'
          | 'editorViews'
          | 'browserTabs'
          | 'leaves'
          | 'closedTerminalTabs'
        >
      >
    | Prefixed<
        'tab',
        Exclude<keyof LayoutTerminalTab | keyof LayoutContentTab, 'terminal' | 'panes'>
      >
    | Prefixed<'tab.terminal', keyof LayoutTerminalCreation>
    | Prefixed<'tab.panes', keyof LayoutTerminalPanes>
    | Prefixed<'group', keyof LayoutGroup>
    | Prefixed<'file', keyof LayoutEditorFile>
    | Prefixed<'browserTab', keyof LayoutBrowserTab>
    // `$key`: the map key the entry is stored under.
    // `ptyGeneration` is in memory only: a load starts every pane's count afresh.
    | Prefixed<'leaf', Exclude<keyof LayoutLeaf, 'sleeping' | 'resume' | 'ptyGeneration'> | '$key'>
    | Prefixed<'leaf.sleeping', keyof LayoutSleepingRecord>
    | Prefixed<'leaf.resume', keyof LayoutSleepingRecord>
    | Prefixed<'closedTab', keyof LayoutClosedTab>
  desktopView:
    | Prefixed<'view', Exclude<keyof DesktopLayoutView, 'groups' | 'panes' | 'editorDrafts'>>
    | Prefixed<'viewGroup', keyof Inner<DesktopLayoutView['groups']>>
    | Prefixed<'viewPane', keyof DesktopLayoutView['panes'][string]>
    | Prefixed<'editorDraft', keyof EditorDraft>
  facts:
    | Prefixed<
        'facts',
        Exclude<keyof LayoutContentFacts, 'terminalRows' | 'scrollback' | 'browserTabs'>
      >
    | Prefixed<'terminalRow', keyof TerminalRowFacts>
    | Prefixed<'scrollback', keyof LayoutContentFacts['scrollback'][string]>
    | Prefixed<'browserLive', keyof BrowserTabLiveState>
  carried: Prefixed<'carried', keyof CarriedSessionFields>
}

/** Every field of the model and of the side data. A new part of a loaded layout fails here. */
export type LayoutSource = {
  [Part in keyof LoadedWorkspaceLayout]: PartSources[Part]
}[keyof LoadedWorkspaceLayout]
