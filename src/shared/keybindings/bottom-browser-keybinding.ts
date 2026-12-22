import type { KeybindingDefinition } from './types'
import { platformBindings } from './definitions-support'

export const BOTTOM_BROWSER_KEYBINDING: KeybindingDefinition = {
  id: 'bottomBrowser.toggle',
  allowInVsCode: true,
  title: 'Open Bottom Browser',
  group: 'Global',
  scope: 'global',
  searchKeywords: ['shortcut', 'bottom browser', 'browser', 'drawer', 'board', 'azure'],
  defaultBindings: platformBindings(['Alt+Backquote']),
  allowInTerminal: true
}
