import type { DesktopSurfaceTabKind } from './tab-groups/tab-types'

/** `openDesktopSurfaceTab`: a desktop-only surface's tab, drawn by the window under its own id. */
export type OpenDesktopSurfaceTabFields = {
  /** The window's id for the tab it drew. */
  tabId: string
  contentType: DesktopSurfaceTabKind
  entityId: string
  isPinned?: true
  groupId?: string
  index?: number
  /** When the window drew the tab, so a later save of it matches main's copy. */
  createdAt?: number
}
