// @vitest-environment happy-dom

import type * as RuntimeRpcCallModule from '@/runtime/rpc/calls/runtime-rpc-call'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, assert, expect, it, vi } from 'vitest'
import { SshEgressIndicator } from '@/components/browser-pane/assemble-chrome/feedback/browser-egress-indicator'
import {
  environment,
  status
} from '@/components/sidebar/worktree-list/listing/host-status-test-fixtures'
import { TooltipProvider } from '@/components/ui/tooltip'
import { createWebRuntimeSessionBrowserTab } from '@/runtime/browser/creation/web-runtime-browser-creation'
import { useAppStore } from '@/store'
import { makeFolderWorkspace } from '@/store/folder-workspaces/folder-workspace.test-fixture'
import {
  drawTabsFromMain,
  type TabsDrawnFromMain
} from '@/store/slices/tabs/tabs-drawn-from-main.test-fixture'
import type { Bot } from '../../../shared/bot-types'
import { BROWSER_SCREENCAST_RUNTIME_CAPABILITY } from '../../../shared/browser/runtime/browser-runtime-capabilities'
import { getDefaultSettings } from '../../../shared/orca-profiles/constants'
import type { RuntimeEnvironmentStatus } from '../../../shared/remote-runtime/host-status/runtime-host-status'
import { FLOATING_TERMINAL_WORKTREE_ID } from '../../../shared/workspace/identity/floating-workspace-id'
import { folderWorkspaceKey } from '../../../shared/workspace/identity/workspace-scope'
import { workspaceIdentityOf } from '../../../shared/window-ownership/window-claims'
import { setWindowOwnershipSnapshot } from './workspace/ownership/window-ownership-client'
import { publishBots, setBotHostListing } from './bot-catalog-snapshot'
import { openWorkspaceBrowserTab } from './browser/workspace/workspace-browser-tab-open'
import { openConnectorPageIn } from './connector-page-browser-open'
import { registerSettingsLeaveGuard } from '@/components/settings/page/settings-leave-guard'

vi.mock('@/runtime/rpc/calls/runtime-rpc-call', async (importOriginal) =>
  (
    await import('@/runtime/workspace-layout/testing/layout-apply-test-transport.test-fixture')
  ).runtimeRpcClientWithLayoutApply({
    ...(await importOriginal<typeof RuntimeRpcCallModule>()),
    callRuntimeRpc: vi.fn().mockResolvedValue({ ok: true })
  })
)
vi.mock('@/runtime/workspace-layout/frames/runtime-layout-client', async (importOriginal) =>
  (
    await import('@/runtime/workspace-layout/testing/layout-apply-test-transport.test-fixture')
  ).runtimeLayoutClientWithTestFrames(await importOriginal())
)
vi.mock('@/runtime/browser/creation/web-runtime-browser-creation', () => ({
  createWebRuntimeSessionBrowserTab: vi.fn(async () => true)
}))

let drawn: TabsDrawnFromMain | null = null

afterEach(() => {
  setWindowOwnershipSnapshot({ claims: [], ownerByWorkspace: {} })
  drawn?.close()
  drawn = null
  cleanup()
  vi.clearAllMocks()
  setBotHostListing({ hosts: [{ hostId: 'local', state: 'live' }], updateNeeded: [] })
  useAppStore.setState(useAppStore.getInitialState(), true)
})

function triageBot(): Bot {
  return {
    id: 'bot',
    name: 'Triage',
    hostId: 'local',
    folder: '/work/triage',
    folderWorkspaceId: 'bot-home',
    agent: 'claude',
    avatar: null,
    paused: false,
    notifications: { needsPermission: true, taskComplete: true, couldNotFinish: true },
    members: [],
    slack: null,
    linear: null,
    github: null,
    chatSessionId: null,
    createdAt: 1,
    updatedAt: 1
  }
}

function screencastRuntimeStatus(): Map<string, RuntimeEnvironmentStatus> {
  return new Map([
    [
      'paired',
      {
        status: { ...status('paired'), capabilities: [BROWSER_SCREENCAST_RUNTIME_CAPABILITY] },
        checkedAt: 1
      }
    ]
  ])
}

it('keeps a paired bot connector tab on the desktop profile inside its bot workspace', async () => {
  const hostId = 'runtime:paired'
  const bot = triageBot()
  const workspaceId = folderWorkspaceKey(bot.folderWorkspaceId)
  const url = 'https://example.com/connect'
  setBotHostListing({ hosts: [{ hostId, state: 'live' }], updateNeeded: [] })
  publishBots([bot], undefined, hostId)
  useAppStore.setState({
    folderWorkspaces: [
      makeFolderWorkspace({
        id: bot.folderWorkspaceId,
        folderPath: bot.folder,
        executionHostId: hostId
      })
    ],
    runtimeEnvironments: [{ ...environment('paired'), name: 'Build Server' }],
    runtimeStatusByEnvironmentId: screencastRuntimeStatus(),
    settings: {
      ...getDefaultSettings('/home/fixture'),
      browserDefaultProfileIdByHostId: { local: 'desktop-profile', [hostId]: 'host-profile' }
    }
  })

  const previousWorkspaceId = useAppStore.getState().activeWorktreeId
  const handoffWorkspaces: (string | null)[] = []
  await expect(
    openConnectorPageIn('local', { id: bot.id, hostId }, url, new AbortController().signal, {
      onBeforeWorkspaceReveal: () => {
        handoffWorkspaces.push(useAppStore.getState().activeWorktreeId)
      }
    })
  ).resolves.toBe(true)
  expect(handoffWorkspaces).toEqual([previousWorkspaceId])
  const state = useAppStore.getState()
  const tab = state.browserTabsByWorktree[workspaceId]?.[0]
  assert(tab)
  expect(tab.sessionProfileId).toBe('desktop-profile')
  expect(state.browserPagesByWorkspace[tab.id]).toMatchObject([
    { url, browserRuntimeEnvironmentId: null }
  ])
  expect(state.activeWorktreeId).toBe(workspaceId)
  expect(state.unifiedTabsByWorktree[workspaceId]).toMatchObject([
    { entityId: tab.id, executionHostId: hostId }
  ])
  expect(state.browserTabsByWorktree[FLOATING_TERMINAL_WORKTREE_ID] ?? []).toHaveLength(0)
  expect(state.floatingWorkspacePanelOpen).toBe(false)

  render(
    <TooltipProvider>
      <SshEgressIndicator worktreeId={workspaceId} />
    </TooltipProvider>
  )
  const indicator = screen.getByRole('button', {
    name: 'Browsing from this device, not Build Server'
  })
  expect(indicator.getAttribute('data-egress')).toBe('local')
  expect(indicator.querySelector('svg.lucide-monitor')).not.toBeNull()

  await openWorkspaceBrowserTab({ workspaceId, url, intent: { kind: 'url' } })
  expect(createWebRuntimeSessionBrowserTab).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ worktreeId: workspaceId, environmentId: 'paired', url })
  )
  expect(useAppStore.getState().browserTabsByWorktree[workspaceId]).toHaveLength(1)
})

it('opens the install page in the floating browser when another window owns the listed bot home', async () => {
  const bot = triageBot()
  const home = folderWorkspaceKey(bot.folderWorkspaceId)
  const url = 'https://example.com/github/install'
  setBotHostListing({ hosts: [{ hostId: 'local', state: 'live' }], updateNeeded: [] })
  publishBots([bot])
  setWindowOwnershipSnapshot({
    claims: [],
    ownerByWorkspace: { [workspaceIdentityOf('local', home)]: 'other' }
  })
  useAppStore.setState({
    settingsOpen: true,
    folderWorkspaces: [
      makeFolderWorkspace({
        id: bot.folderWorkspaceId,
        folderPath: bot.folder,
        executionHostId: 'local'
      })
    ],
    settings: { ...getDefaultSettings('/home/fixture'), floatingTerminalEnabled: false }
  })
  drawn = await drawTabsFromMain(useAppStore)
  const pages: string[] = []
  await expect(
    openConnectorPageIn('local', bot, url, new AbortController().signal, {
      keepViewForForeignHome: true,
      onOpenedInOrca: (page) => {
        if (page) {
          pages.push(page.browserPageId)
        }
      }
    })
  ).resolves.toBe(true)
  const state = useAppStore.getState()
  expect(state.settingsOpen).toBe(false)
  expect(state.floatingWorkspacePanelOpen).toBe(true)
  expect(state.browserTabsByWorktree[home] ?? []).toHaveLength(0)
  const tab = state.browserTabsByWorktree[FLOATING_TERMINAL_WORKTREE_ID]?.[0]
  assert(tab)
  expect(pages).toEqual([tab.activePageId])
  expect(state.browserPagesByWorkspace[tab.id]).toMatchObject([{ url }])
})

it('closes Settings when falling back to the floating browser, telling the caller once', async () => {
  useAppStore.setState({
    settingsOpen: true,
    settings: { ...getDefaultSettings('/home/fixture'), floatingTerminalEnabled: false }
  })
  drawn = await drawTabsFromMain(useAppStore)
  const settingsAtReveal: boolean[] = []
  const result = await openConnectorPageIn(
    'local',
    { id: 'unlisted-bot', hostId: 'runtime:paired' },
    'https://example.com/connect',
    new AbortController().signal,
    { onBeforeWorkspaceReveal: () => settingsAtReveal.push(useAppStore.getState().settingsOpen) }
  )

  expect(result).toBe(true)
  expect(settingsAtReveal).toEqual([true])
  expect(useAppStore.getState()).toMatchObject({
    settingsOpen: false,
    floatingWorkspacePanelOpen: true
  })
})

it('opens nothing when unsaved Settings changes are kept', async () => {
  useAppStore.setState({
    settingsOpen: true,
    settings: { ...getDefaultSettings('/home/fixture'), floatingTerminalEnabled: false }
  })
  const unregister = registerSettingsLeaveGuard(async () => false)
  try {
    await expect(
      openConnectorPageIn(
        'local',
        { id: 'unlisted-bot', hostId: 'runtime:paired' },
        'https://example.com/connect',
        new AbortController().signal
      )
    ).resolves.toBe(false)
  } finally {
    unregister()
  }
  const state = useAppStore.getState()
  expect(state.settingsOpen).toBe(true)
  expect(state.floatingWorkspacePanelOpen).toBe(false)
  expect(state.browserTabsByWorktree[FLOATING_TERMINAL_WORKTREE_ID] ?? []).toHaveLength(0)
})

it('opens a local loopback page over the view that owns setup, closing Settings', async () => {
  const url = 'http://127.0.0.1:34123/authorize'
  useAppStore.setState({
    settingsOpen: true,
    settings: { ...getDefaultSettings('/home/fixture'), floatingTerminalEnabled: false }
  })
  drawn = await drawTabsFromMain(useAppStore)

  await expect(
    openConnectorPageIn(
      'local',
      { id: 'bot', hostId: 'local' },
      url,
      new AbortController().signal,
      {
        keepView: true
      }
    )
  ).resolves.toBe(true)

  const state = useAppStore.getState()
  expect(state.settingsOpen).toBe(false)
  expect(state.floatingWorkspacePanelOpen).toBe(true)
  const tab = state.browserTabsByWorktree[FLOATING_TERMINAL_WORKTREE_ID]?.[0]
  assert(tab)
  expect(state.browserPagesByWorkspace[tab.id]).toMatchObject([{ url }])
})

it('loads a listed bot workspace missing from the catalog before opening on its paired server', async () => {
  const hostId = 'runtime:paired'
  const bot = triageBot()
  const url = 'https://example.com/connect'
  setBotHostListing({ hosts: [{ hostId, state: 'live' }], updateNeeded: [] })
  publishBots([bot], undefined, hostId)
  const fetchFolderWorkspaces = vi.fn(async () => {
    useAppStore.setState({
      folderWorkspaces: [
        makeFolderWorkspace({
          id: bot.folderWorkspaceId,
          folderPath: bot.folder,
          executionHostId: hostId
        })
      ]
    })
  })
  useAppStore.setState({
    fetchFolderWorkspaces,
    runtimeEnvironments: [environment('paired')],
    runtimeStatusByEnvironmentId: screencastRuntimeStatus()
  })

  await openConnectorPageIn('paired', { id: bot.id, hostId }, url, new AbortController().signal)

  expect(fetchFolderWorkspaces).toHaveBeenCalledExactlyOnceWith({ runtimeEnvironmentId: 'paired' })
  expect(createWebRuntimeSessionBrowserTab).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      worktreeId: folderWorkspaceKey(bot.folderWorkspaceId),
      environmentId: 'paired',
      url
    })
  )
})
