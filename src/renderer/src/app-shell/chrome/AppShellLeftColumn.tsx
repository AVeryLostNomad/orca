import { Fragment } from 'react'
import type React from 'react'
import { cn } from '@/lib/class-names'
import { sidebarDrawerAttributes, sidebarDrawerClassName } from '../sidebar-drawer'
import type { AppChromeLayout } from './use-app-chrome-layout'

type LeftColumnLayout = Pick<
  AppChromeLayout,
  | 'appRailVisible'
  | 'appRailWidth'
  | 'leftDrawerPhase'
  | 'showSidebar'
  | 'sidebarOpen'
  | 'listHiddenByRailPage'
  | 'leftTitlebarChromeLayout'
  | 'leftSidebarStyle'
>

/** Whether the column holds the workspace list, rather than it sitting directly in the shell row. */
export function isWorkspaceListInColumn(
  layout: Pick<LeftColumnLayout, 'appRailVisible' | 'leftTitlebarChromeLayout' | 'showSidebar'>
): boolean {
  return (
    layout.showSidebar && (layout.appRailVisible || layout.leftTitlebarChromeLayout.shouldMount)
  )
}

/**
 * The left titlebar, the optional app rail and the workspace list.
 * Why one keyed slot with the rail on: the list (its focus, local state, and dialogs such as Workspace details with an
 * unsaved draft, plus the Workspace Board) must survive view changes, so with the rail on it always sits in the
 * column's keyed viewport. An active workspace, a rail page or the header mounting must never move it, because moving
 * it would remount it. On a rail page the viewport collapses to zero width.
 * With the rail off the DOM is exactly the plain sidebar layout (the column viewport when the header mounts, else
 * direct). A rail flag flip therefore keeps the list only while the header is mounted; with no header it remounts
 * once. That is accepted: the in-app toggle lives on Settings, where the list is not mounted, and at startup the
 * header is mounted because the list defaults open.
 * A collapsed list peeks as a drawer from the same viewport, right of a docked rail, so peeking never remounts it.
 */
export function AppShellLeftColumn({
  layout,
  titlebarLeftControls,
  rail,
  list
}: {
  layout: LeftColumnLayout
  titlebarLeftControls: React.ReactNode
  rail: React.ReactNode
  list: React.ReactNode
}): React.JSX.Element {
  const railOn = layout.appRailVisible
  const { shouldMount, isFloating } = layout.leftTitlebarChromeLayout
  const listInColumn = isWorkspaceListInColumn(layout)
  const drawerPhase = layout.leftDrawerPhase
  const drawerShown = listInColumn && drawerPhase !== 'none'
  // Why above a peeking drawer: the toggle must never slide out from under the pointer.
  const floatingHeaderClassName = `titlebar-left-floating absolute top-0 left-0 w-max ${
    drawerShown ? 'z-50' : 'z-10 border-r border-border'
  }`
  const listDirect = layout.showSidebar && !railOn && !shouldMount
  // The header follows the chrome layout, not the list's slot: with the rail on the list is always in the column.
  const header =
    listInColumn && shouldMount ? (
      <div
        key="titlebar-left"
        // The floating header covers the center border; restore the seam and size to its own controls.
        className={
          railOn
            ? // Why: first in the DOM so Tab follows the screen (titlebar, rail, list); spans rail and list from this
              // column's live width, so drag resizes still track.
              `titlebar-left ${isFloating ? floatingHeaderClassName : 'absolute inset-x-0 top-0 z-10'}`
            : `titlebar-left${isFloating ? ` ${floatingHeaderClassName}` : ''}`
        }
        style={
          railOn
            ? layout.sidebarOpen
              ? layout.leftSidebarStyle
              : undefined
            : {
                // Why: custom sidebar appearances are scoped to the sidebar root; mirror those vars onto the header in the same left-column panel.
                ...(layout.sidebarOpen ? layout.leftSidebarStyle : undefined),
                // Why: size from the wrapper's live width so the header tracks in-flight drag resizes (persisted to Zustand only on mouseup).
                width: layout.sidebarOpen ? '100%' : undefined
              }
        }
      >
        {titlebarLeftControls}
      </div>
    ) : null
  const column =
    railOn || listInColumn ? (
      // Remove the collapsed header from flex layout so panes reclaim the left edge.
      <div
        key="left-column"
        // Rail pages' ⌘F treats focus left here (rail, list, left titlebar) as page focus.
        data-app-left-column=""
        data-sidebar-tinted={layout.sidebarOpen && layout.leftSidebarStyle ? '' : undefined}
        className={
          railOn
            ? 'relative flex min-h-0 shrink-0 flex-row'
            : `flex min-h-0 flex-col shrink-0${layout.sidebarOpen ? '' : ' relative w-0 overflow-visible'}`
        }
      >
        {header}
        {railOn ? (
          // One stable position across views so a page switch never remounts the rail and drops keyboard focus.
          <div key="app-rail" className="flex min-h-0 shrink-0 flex-col">
            {/* The left titlebar covers this gap so the traffic-light row spans rail and list. */}
            {shouldMount ? <div className="h-(--app-header-height) shrink-0" /> : null}
            {rail}
          </div>
        ) : null}
        {listInColumn ? (
          // Keep a shrinkable flex viewport below the fixed header so the sidebar can scroll.
          <div
            key="worktree-list"
            {...sidebarDrawerAttributes('left', drawerPhase)}
            // Rail-on only, so the flag-off DOM stays exactly the plain layout.
            data-left-column-list={railOn ? '' : undefined}
            // Why tinted: a drawer paints its own header row, above the list that carries the tint.
            style={
              drawerShown ? { ...layout.leftSidebarStyle, left: layout.appRailWidth } : undefined
            }
            className={cn(
              'flex min-h-0 flex-col',
              drawerShown
                ? ['bg-worktree-sidebar', sidebarDrawerClassName('left', drawerPhase)]
                : railOn
                  ? [
                      'shrink-0',
                      layout.sidebarOpen
                        ? 'mt-(--app-header-height)'
                        : layout.listHiddenByRailPage
                          ? 'w-0 overflow-hidden'
                          : 'w-0'
                    ]
                  : 'flex-1'
            )}
          >
            {/* The drawer's own header row sits under the fixed floating header. */}
            {drawerShown && header ? (
              <div aria-hidden className="h-(--app-header-height) shrink-0" />
            ) : null}
            {/* The list fills the column, which grows past the saved width when the header needs more room. */}
            <div className={cn('flex min-h-0 flex-1', !railOn && '*:grow')}>{list}</div>
          </div>
        ) : null}
      </div>
    ) : null
  return (
    <>
      {column}
      {listDirect ? <Fragment key="worktree-list-direct">{list}</Fragment> : null}
    </>
  )
}
