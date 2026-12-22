import type { Tab } from '../../../../shared/workspace-layout/tab-groups/tab-types'
import type { TabBarItem } from './model/tab-bar-item-model'

/** VS Code (code-server) chips: overlay-rendered tabs keyed by their entity id. */
export function buildEmbeddedTabBarItem(
  id: string,
  codeServerMap: Map<string, { id: string; label: string }>,
  unifiedTabByVisibleId: Map<string, Tab>
): TabBarItem | null {
  const data = codeServerMap.get(id)
  if (!data) {
    return null
  }
  const unifiedTab = unifiedTabByVisibleId.get(id)
  return {
    type: 'vscode',
    id,
    unifiedTabId: unifiedTab?.id ?? data.id,
    isPinned: unifiedTab?.isPinned === true,
    data
  }
}
