import React, { useCallback, useEffect, useMemo } from 'react'
import { useAppStore } from '@/store/index'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { TooltipProvider } from '@/components/ui/tooltip'
import SidebarHeader from './chrome/SidebarHeader'
import SidebarNav from './chrome/SidebarNav'
import { ScopedWindowSidebarHost } from './chrome/TabWindowSidebarHost'
import { SidebarResizeSeam } from './chrome/SidebarResizeSeam'
import { useSidebarHostPaging } from './use-sidebar-host-paging'
import { useAgentsCollapseState } from './use-agents-collapse-state'
import {
  sidebarDrawerAttributes,
  sidebarDrawerClassName,
  type SidebarDrawerPhase
} from '@/app-shell/sidebar-drawer'
import { cn } from '@/lib/class-names'
export { WORKTREE_SIDEBAR_RESIZE_HANDLE_CLASS_NAME } from './chrome/SidebarResizeSeam'
import {
  isBotWindow,
  isProjectWindow,
  isSingleWorkspaceWindow,
  isTabWindow,
  useCurrentWindowProjectClaim
} from '@/lib/workspace/ownership/window-ownership-client'
import { useWorkspaceSidebarResize } from './chrome/use-workspace-sidebar-resize'
import { LazySetupScriptPromptCard } from './setup-script-prompts/LazySetupScriptPromptCard'
import { SidebarUpdatePillGate } from './updates/SidebarUpdatePillGate'
import { WorktreeListGate } from './worktree-list/listing/WorktreeListGate'
import WslMovedProjectsSection from '../wsl-move/WslMovedProjectsSection'
import HiddenProjectsSection from './hidden-projects/HiddenProjectsSection'
import SidebarToolbar from './chrome/SidebarToolbar'
import WorkspaceKanbanDrawer from './workspace-board/surface/WorkspaceKanbanDrawer'
import type { VirtualizedScrollAnchor } from '@/lib/list-interaction/virtualized-scrolling/useVirtualizedScrollAnchor'
import { ActivityThreadCollapseContext } from '@/components/activity/thread-list/activity-thread-collapse-context'
import { useSidebarProjectDrop } from './project-admission/drop/useSidebarProjectDrop'
import { SidebarProjectDropOverlay } from './project-admission/drop/SidebarProjectDropOverlay'
import { useWorkspaceBoardPanel } from './workspace-board/surface/useWorkspaceBoardPanel'
import { useWorkspaceRevealBodyRedirect } from './worktree-list/navigation/use-workspace-reveal-body-redirect'
import { resolveLeftSidebarStyleVariables } from '@/app-shell/appearance/left-sidebar-appearance'
import { isPairedWebClientWindow } from '@/app-shell/chrome/desktop-window-chrome'
import {
  AgentDashboardSidebarHost,
  MainSidebarBotsSection,
  SidebarBotsSection
} from './sidebar-lazy-sections'
import { LoadingMarker, SidebarLoadingBoundary, SidebarLoadingStatus } from './SidebarLoadingStatus'
import { SidebarActivityBody, ThreadsSection } from './sidebar-activity-body'
import { LocalGitToolchainScanBanner } from '../repo/toolchain/LocalGitToolchainScanBanner'
import { SeveredTerminalDaemonBanner } from '../maintenance/terminal-daemon/SeveredTerminalDaemonBanner'
import { StalledTerminalDaemonBanner } from '../maintenance/terminal-daemon/StalledTerminalDaemonBanner'
import { WslSidebarAskSlot } from '../wsl-move/WslSidebarAskSlot'
import { SidebarBotsSplit, SidebarProjectsListSlot } from './SidebarBotsSplit'
import { SidebarContentViewport } from './SidebarContentViewport'
import { SidebarSectionDragArea } from './SidebarSectionDragOverlay'
import { PROJECTS_SECTION_GROUP_KEY } from '../../../../shared/sidebar-list/sections/group-keys'
import { selectSidebarBotsShown } from './worktree-list/navigation/sidebar-keyboard-cycle-state'
import { selectActivityInboxEnabled } from '@/lib/activity-center-enabled'
import { WorktreeCardsIntroNotice } from './workspace-card/template/WorktreeCardsIntroNotice'
import {
  selectRailPageHidesWorkspaceList,
  selectWorkspaceListOpen,
  WORKSPACE_LIST_REGION_ID
} from '@/components/app-rail/app-rail-layout'
import { useRailPageListFocusRelease } from '@/components/app-rail/rail-page-list-focus-loss'
import { setWorkspaceListRegionPresent } from '@/components/app-rail/workspace-list-region-presence'
import { SidebarModalHost } from './SidebarModalHost'
import { isWorkspaceBoardAvailable } from '../../../../shared/settings/workspace-board-availability'
import { appStoreActions } from '@/store/actions'
import { sidebarSectionOrder } from '../../../../shared/sidebar-section-order'

type SidebarProps = {
  worktreeScrollOffsetRef: React.MutableRefObject<number>
  worktreeScrollAnchorRef: React.MutableRefObject<VirtualizedScrollAnchor>
  drawerPhase?: SidebarDrawerPhase
  /** True when no wrapping element provides the drawer overlay, so the list must position itself. */
  drawerSelfPositioned?: boolean
}

function Sidebar({
  worktreeScrollOffsetRef,
  worktreeScrollAnchorRef,
  drawerPhase = 'none',
  drawerSelfPositioned = false
}: SidebarProps): React.JSX.Element {
  // Whether the list shows: collapsed on a rail page (rail on) while the saved choice stays.
  const sidebarOpen = useAppStore(selectWorkspaceListOpen)
  // Why the saved choice: a rail page only hides the rows (zero width, inert), so their drafts, open dialogs, sort
  // session and smart-sort latch survive the visit; only the user's own collapse unmounts them.
  const drawerShown = drawerPhase !== 'none'
  // Docked, peeking, or sliding away as a drawer: the list content renders in each.
  const sidebarVisible = sidebarOpen || drawerShown
  const rowsMounted = useAppStoreKey('sidebarOpen') || drawerShown
  const hiddenByRailPage = useAppStore(selectRailPageHidesWorkspaceList) && !drawerShown
  useRailPageListFocusRelease(hiddenByRailPage)
  const repoCount = useAppStoreKey('repos', (s) => s.length)
  const startupWorktreeRefreshCompleted = useAppStoreKey('startupWorktreeRefreshCompleted')
  const settings = useAppStoreKey('settings')
  const projectScoped = isProjectWindow()
  const projectClaim = useCurrentWindowProjectClaim()
  const botScoped = isBotWindow()
  const tabWindow = isTabWindow()
  const workspaceScoped = isSingleWorkspaceWindow()
  const setScoped = projectScoped || botScoped || workspaceScoped
  const sidebarBody = useAppStoreKey('sidebarBody', (s) =>
    setScoped ? 'workspaces' : (s ?? 'workspaces')
  )
  const showAgentDashboard = !setScoped && settings?.experimentalAgentDashboardPopout === true
  // Frozen per profile at first load: new profiles get no Workspace board entry point at all.
  const workspaceBoardAvailable = isWorkspaceBoardAvailable(settings)
  // With the experimental Activity Center and app rail on, Activity is an inbox opened from the rail; it mounts only while open.
  const activityInbox = useAppStore((s) => !setScoped && selectActivityInboxEnabled(s))
  const agentDashboardDrawerOpen = useAppStoreKey('agentDashboardDrawerOpen')
  const agentReadFilter = useAppStoreKey('agentsReadFilter')
  const agentGroupBy = useAppStoreKey('agentsGroupBy')
  const [agentQuery, setAgentQuery] = React.useState('')
  const [agentOptionsTarget, setAgentOptionsTarget] = React.useState<HTMLDivElement | null>(null)
  const [activityCountTarget, setActivityCountTarget] = React.useState<HTMLSpanElement | null>(null)
  const [collapseTarget, setCollapseTarget] = React.useState<HTMLDivElement | null>(null)
  const [agentBadgeTarget, setAgentBadgeTarget] = React.useState<HTMLSpanElement | null>(null)
  const [agentBadgeTooltipTarget, setAgentBadgeTooltipTarget] =
    React.useState<HTMLSpanElement | null>(null)
  const agentsScrollTopRef = React.useRef(0)
  const agentsCollapseState = useAgentsCollapseState()
  const statusBarVisible = useAppStoreKey('statusBarVisible')
  const leftSidebarStyle = useMemo(() => resolveLeftSidebarStyleVariables(settings), [settings])
  const { dropOwnerRef, dropHandlers, affordance } = useSidebarProjectDrop()
  const {
    workspaceBoardOpen,
    workspaceBoardRenderedOpen,
    workspaceBoardDragPreviewOpen,
    workspaceBoardMenuOpen,
    toggleWorkspaceBoard,
    handleWorkspaceBoardOpenChange,
    setWorkspaceBoardMenuOpen,
    closeWorkspaceBoard,
    previewWorkspaceBoardFromDrag,
    solidifyWorkspaceBoardFromDrag,
    cancelWorkspaceBoardDragPreview
  } = useWorkspaceBoardPanel()

  const previousRepoCountRef = React.useRef(repoCount)
  useEffect(() => {
    const repoCountChanged = previousRepoCountRef.current !== repoCount
    previousRepoCountRef.current = repoCount
    // Why: App owns the initial all-host scan; partial startup catalogs must not trigger broad scans or stale-state purges.
    if (startupWorktreeRefreshCompleted && repoCountChanged && repoCount > 0) {
      void appStoreActions.fetchAllWorktrees()
    }
  }, [repoCount, startupWorktreeRefreshCompleted])

  useEffect(() => {
    if (!sidebarOpen && workspaceBoardRenderedOpen) {
      closeWorkspaceBoard()
    }
  }, [closeWorkspaceBoard, sidebarOpen, workspaceBoardRenderedOpen])

  useEffect(() => {
    if (!showAgentDashboard && agentDashboardDrawerOpen) {
      appStoreActions.setAgentDashboardDrawerOpen(false)
    }
  }, [agentDashboardDrawerOpen, showAgentDashboard])

  const { containerRef, onResizeStart } = useWorkspaceSidebarResize(sidebarVisible)

  const drawerCoversSeam =
    workspaceBoardRenderedOpen || (showAgentDashboard && agentDashboardDrawerOpen)

  useWorkspaceRevealBodyRedirect(sidebarVisible && sidebarBody === 'agents')
  const sidebarProjectsFirst = useAppStoreKey('sidebarProjectsFirst')
  const sidebarThreadsPosition = useAppStoreKey('sidebarThreadsPosition')
  const sectionOrder = sidebarSectionOrder({ sidebarProjectsFirst, sidebarThreadsPosition })
  // One reading with the workspace shortcut, which must know a Projects fold applies before Bots mounts.
  const botsShown = useAppStore((s) => !setScoped && selectSidebarBotsShown(s))
  const threadsEnabled = !setScoped && settings?.experimentalThreadsView === true
  const threadsShown = threadsEnabled && sidebarBody !== 'agents'
  const projectsCollapsed = useAppStoreKey(
    'collapsedGroups',
    (collapsedGroups) => botsShown && collapsedGroups.has(PROJECTS_SECTION_GROUP_KEY)
  )
  const sidebarRef = React.useCallback(
    (node: HTMLDivElement | null) => {
      containerRef.current = node
      dropOwnerRef(!setScoped && sidebarOpen ? node : null)
      setWorkspaceListRegionPresent(node !== null)
    },
    [containerRef, dropOwnerRef, setScoped, sidebarOpen]
  )

  const hostPaging = useSidebarHostPaging({
    scrollOffsetRef: worktreeScrollOffsetRef,
    scrollAnchorRef: worktreeScrollAnchorRef,
    followsReveals: !setScoped
  })

  // The board drawer anchors beside a docked sidebar, so opening it from the drawer docks first.
  const handleWorkspaceBoardToggle = useCallback(() => {
    if (drawerPhase === 'open') {
      appStoreActions.setSidebarOpen(true)
    }
    toggleWorkspaceBoard()
  }, [drawerPhase, toggleWorkspaceBoard])

  const selfDrawerPhase = drawerSelfPositioned ? drawerPhase : 'none'

  const botsSection =
    botsShown && (sidebarVisible || MainSidebarBotsSection.isLoaded()) ? (
      <SidebarBotsSplit
        key="bots"
        projectsCollapsed={projectsCollapsed}
        projectsFirst={sidebarProjectsFirst}
      >
        <SidebarLoadingBoundary section="bots">
          <MainSidebarBotsSection.WithFallback
            recoveryEnabled={sidebarVisible}
            sidebarOpen={sidebarVisible}
            fallback={<LoadingMarker active={sidebarVisible} />}
            onOpenBot={closeWorkspaceBoard}
            reorderable
          />
        </SidebarLoadingBoundary>
      </SidebarBotsSplit>
    ) : null
  const projectsSection = (
    <React.Fragment key="projects">
      <SidebarHeader
        activityInbox={activityInbox}
        activityBadgeTarget={setAgentBadgeTarget}
        activityTooltipTarget={setAgentBadgeTooltipTarget}
        onWorkspaceBoardMenuOpenChange={setWorkspaceBoardMenuOpen}
        activityOptionsTarget={setAgentOptionsTarget}
        activityCountTarget={setActivityCountTarget}
        collapsible={botsShown}
        reorderable={botsShown || threadsShown}
        projectsCollapseTarget={setCollapseTarget}
        projectScoped={projectScoped}
        hostPaging={hostPaging}
      />
      {!isPairedWebClientWindow() && (
        <>
          <SeveredTerminalDaemonBanner />
          <StalledTerminalDaemonBanner />
        </>
      )}
      {projectScoped ? null : (
        <ActivityThreadCollapseContext.Provider value={agentsCollapseState}>
          <SidebarActivityBody
            inbox={activityInbox}
            active={sidebarBody === 'agents'}
            readFilter={agentReadFilter}
            setReadFilter={appStoreActions.setAgentsReadFilter}
            groupBy={agentGroupBy}
            setGroupBy={appStoreActions.setAgentsGroupBy}
            query={agentQuery}
            setQuery={setAgentQuery}
            optionsTarget={agentOptionsTarget}
            countTarget={activityCountTarget}
            badgeTarget={agentBadgeTarget}
            badgeTooltipTarget={agentBadgeTooltipTarget}
            scrollTopRef={agentsScrollTopRef}
          />
        </ActivityThreadCollapseContext.Provider>
      )}
      {sidebarBody !== 'agents' && (
        <>
          {projectsCollapsed ? null : (
            <>
              <LocalGitToolchainScanBanner />
              <WslSidebarAskSlot />
              <WorktreeCardsIntroNotice />
            </>
          )}
          <SidebarProjectsListSlot
            botsShown={botsShown || threadsShown}
            collapsed={projectsCollapsed}
          >
            <WorktreeListGate
              visible={sidebarVisible && !projectsCollapsed}
              hostPaging={hostPaging}
              scrollOffsetRef={worktreeScrollOffsetRef}
              scrollAnchorRef={worktreeScrollAnchorRef}
              workspaceBoardOpen={workspaceBoardOpen}
              onWorktreeCardClick={closeWorkspaceBoard}
              // Omitted callbacks fall back to the no-op that turns the drag-to-board preview off.
              {...(workspaceBoardAvailable
                ? {
                    onWorkspaceBoardDragPreviewStart: previewWorkspaceBoardFromDrag,
                    onWorkspaceBoardDragPreviewCommit: solidifyWorkspaceBoardFromDrag,
                    onWorkspaceBoardDragPreviewCancel: cancelWorkspaceBoardDragPreview
                  }
                : {})}
              projectsCollapseTarget={collapseTarget}
            />
          </SidebarProjectsListSlot>
          {projectsCollapsed || projectScoped ? null : <WslMovedProjectsSection />}
          {projectsCollapsed || projectScoped ? null : <HiddenProjectsSection />}
        </>
      )}
    </React.Fragment>
  )
  const sections = {
    bots: botsSection,
    projects: projectsSection,
    threads: threadsEnabled && (
      <ThreadsSection
        key="threads"
        visible={threadsShown && sidebarVisible}
        onOpen={closeWorkspaceBoard}
        projectsFirst={sectionOrder.indexOf('projects') < sectionOrder.indexOf('threads')}
      />
    )
  }

  return (
    <TooltipProvider>
      {/* Why: the handle lives outside the clipped sidebar so its outer half isn't cut off. */}
      <div
        className={cn(
          'relative flex min-h-0 flex-shrink-0 scrollbar-sleek-parent',
          sidebarDrawerClassName('left', selfDrawerPhase)
        )}
        {...sidebarDrawerAttributes('left', selfDrawerPhase)}
      >
        <div
          ref={sidebarRef}
          data-sidebar-content-shell=""
          // Lets the app-rail shell fill the content panel's rounded corners with the tint (main.css).
          data-sidebar-tinted={leftSidebarStyle ? '' : undefined}
          id={WORKSPACE_LIST_REGION_ID}
          className="relative min-h-0 flex-shrink-0 grow bg-worktree-sidebar flex flex-col overflow-hidden"
          style={leftSidebarStyle}
          // Hidden rows stay mounted but out of the tab order, pointer and accessibility tree.
          inert={hiddenByRailPage || undefined}
          aria-hidden={hiddenByRailPage || undefined}
          {...(setScoped ? {} : dropHandlers)}
        >
          {/* Keep one history owner across sidebar toggles, including clients without IndexedDB. */}
          {(rowsMounted || threadsEnabled) && (
            <>
              <SidebarSectionDragArea sidebarStyle={leftSidebarStyle}>
                <SidebarContentViewport>
                  {botScoped ? (
                    <SidebarBotsSection.WithFallback
                      fallback={<SidebarLoadingStatus section="bots" />}
                      onOpenBot={closeWorkspaceBoard}
                      windowScoped
                    />
                  ) : workspaceScoped || projectScoped ? (
                    <ScopedWindowSidebarHost
                      visible={sidebarVisible}
                      isTab={tabWindow}
                      projectRepoId={projectClaim?.repoId}
                      onOpenBot={closeWorkspaceBoard}
                      worktreeScrollOffsetRef={worktreeScrollOffsetRef}
                      worktreeScrollAnchorRef={worktreeScrollAnchorRef}
                      workspaceBoardOpen={workspaceBoardOpen}
                      onWorktreeCardClick={closeWorkspaceBoard}
                      onWorkspaceBoardMenuOpenChange={setWorkspaceBoardMenuOpen}
                      onWorkspaceBoardDragPreviewStart={previewWorkspaceBoardFromDrag}
                      onWorkspaceBoardDragPreviewCommit={solidifyWorkspaceBoardFromDrag}
                      onWorkspaceBoardDragPreviewCancel={cancelWorkspaceBoardDragPreview}
                      projectsCollapseTarget={collapseTarget}
                      onProjectsCollapseTargetChange={setCollapseTarget}
                    />
                  ) : (
                    <>
                      {!rowsMounted || (activityInbox && sidebarBody === 'agents') ? null : (
                        <SidebarNav projectScoped={false} />
                      )}
                      {sectionOrder.map((section) =>
                        rowsMounted || section === 'threads' ? sections[section] : null
                      )}
                    </>
                  )}
                </SidebarContentViewport>
              </SidebarSectionDragArea>

              {/* Popped-out windows omit setup prompts, update pills, and the bottom settings/footer bar. */}
              {!rowsMounted || setScoped ? null : (
                <div className="relative mt-auto shrink-0">
                  <LazySetupScriptPromptCard />
                  <SidebarUpdatePillGate />

                  <SidebarToolbar
                    workspaceBoardAvailable={workspaceBoardAvailable}
                    workspaceBoardOpen={workspaceBoardOpen}
                    workspaceBoardDragPreviewOpen={workspaceBoardDragPreviewOpen}
                    onWorkspaceBoardToggle={handleWorkspaceBoardToggle}
                    projectScoped={false}
                  />
                </div>
              )}
            </>
          )}

          {!setScoped && sidebarOpen && affordance.visible ? (
            <SidebarProjectDropOverlay affordance={affordance} />
          ) : null}
        </div>

        {sidebarVisible && (
          <SidebarResizeSeam drawerCoversSeam={drawerCoversSeam} onResizeStart={onResizeStart} />
        )}
      </div>

      <SidebarModalHost />
      {!setScoped && sidebarOpen ? (
        <WorkspaceKanbanDrawer
          leftSidebarStyle={leftSidebarStyle}
          open={workspaceBoardRenderedOpen}
          statusBarVisible={statusBarVisible}
          dragPreview={workspaceBoardDragPreviewOpen}
          preserveOpenForMenu={workspaceBoardMenuOpen}
          onOpenChange={handleWorkspaceBoardOpenChange}
          onMenuOpenChange={setWorkspaceBoardMenuOpen}
          hostPageId={hostPaging.activePage.id}
        />
      ) : null}
      {showAgentDashboard ? (
        <AgentDashboardSidebarHost.WithFallback
          fallback={null}
          sidebarOpen={sidebarOpen}
          workspaceBoardOpen={workspaceBoardOpen}
          closeWorkspaceBoard={closeWorkspaceBoard}
          leftSidebarStyle={leftSidebarStyle}
          statusBarVisible={statusBarVisible}
        />
      ) : null}
    </TooltipProvider>
  )
}

export default React.memo(Sidebar)
