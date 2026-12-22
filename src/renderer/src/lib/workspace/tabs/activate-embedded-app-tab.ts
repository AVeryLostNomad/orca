import type { useAppStore } from '../../../store/index'
import type { TypeCyclableTab } from '@/lib/workspace/tabs/tab-type-cycle'

/** Activate a VS Code or Data Studio tab: its entity first, then the exact split copy. */
export function activateEmbeddedAppTab(
  store: ReturnType<typeof useAppStore.getState>,
  type: 'vscode' | 'datastudio',
  tab: Pick<TypeCyclableTab, 'id' | 'tabId'>,
  worktreeId: string | null
): void {
  if (type === 'vscode') {
    store.setActiveCodeServerTab(tab.id)
  } else {
    store.setActiveDataStudioTab(tab.id)
  }
  if (tab.tabId) {
    store.activateTab?.(tab.tabId)
  }
  store.setActiveTabType(type, worktreeId)
}
