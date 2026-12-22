import { expect, it } from 'vitest'
import { LOCAL_EXECUTION_HOST_ID } from '../../execution-host/execution-host'
import { loadWorkspaceLayoutWithoutReport } from '../persistence/workspace-layout-load'
import { nameBasedLoadContext } from '../persistence/workspace-layout-minted-ids'
import { saveWorkspaceLayout } from '../persistence/workspace-layout-save'
import { emptyLayoutBeside } from '../invariants/workspace-layout-model-rules'
import { publishWorkspaceLayout } from '../published-layout/workspace-layout-published'
import { workspaceSessionStateSchema } from '../../workspace-session/workspace-session-schema'
import type { DesktopSurfaceTabKind } from '../tab-groups/tab-types'
import { build, testContext, WS } from './workspace-layout-command.test-fixture'

const open = (contentType: DesktopSurfaceTabKind, tabId: string, entityId = tabId) => ({
  type: 'openDesktopSurfaceTab' as const,
  workspace: WS,
  tabId,
  contentType,
  entityId,
  groupId: 'group-1'
})

it('keeps embedded and notes tabs through the frame main publishes and a restart', () => {
  const { model } = build(testContext(), [
    open('vscode', 'tab-code', 'code-1'),
    open('datastudio', 'tab-data', 'data-1'),
    { ...open('workspace-notes', 'tab-notes'), isPinned: true }
  ])
  // A pinned tab leads its group.
  const expected = [
    ['tab-notes', 'workspace-notes', 'tab-notes'],
    ['tab-code', 'vscode', 'code-1'],
    ['tab-data', 'datastudio', 'data-1']
  ]
  const framed = publishWorkspaceLayout(model.workspaces[WS]!, LOCAL_EXECUTION_HOST_ID)
  expect(framed.tabs.map((tab) => [tab.id, tab.kind, tab.entityId])).toEqual(expected)

  const saved = saveWorkspaceLayout({ layout: model, ...emptyLayoutBeside() })
  const onDisk = workspaceSessionStateSchema.parse(JSON.parse(JSON.stringify(saved)))
  const { layout } = loadWorkspaceLayoutWithoutReport(
    LOCAL_EXECUTION_HOST_ID,
    onDisk,
    nameBasedLoadContext()
  )
  const restored = publishWorkspaceLayout(layout.workspaces[WS]!, LOCAL_EXECUTION_HOST_ID)
  expect(restored.tabs.map((tab) => [tab.id, tab.kind, tab.entityId])).toEqual(expected)
  expect(restored.tabs[0]!.isPinned).toBe(true)
})

it('shows the tab main already holds on a second open, naming the newer record', () => {
  const { model, results } = build(testContext(), [
    open('vscode', 'tab-code', 'code-1'),
    open('vscode', 'tab-other', 'code-2')
  ])
  expect(results[1]!.tabId).toBe('tab-code')
  expect(model.workspaces[WS]!.tabs).toMatchObject([{ id: 'tab-code', entityId: 'code-2' }])
})
