import { z } from 'zod'
import { RUNTIME_NAVIGATION_TARGETS } from '../runtime-navigation'
import { BrowserPageCreationPlacement } from '../browser-client-host-placement'
import { OptionalString } from './rpc-param-primitives'

export const BROWSER_TAB_SPLIT_DIRECTIONS = ['left', 'right', 'up', 'down'] as const
export type BrowserTabSplitDirection = (typeof BROWSER_TAB_SPLIT_DIRECTIONS)[number]

export function isBrowserTabSplitDirection(value: string): value is BrowserTabSplitDirection {
  return BROWSER_TAB_SPLIT_DIRECTIONS.some((direction) => direction === value)
}

export const BrowserTabCreateParams = z.object({
  url: OptionalString,
  worktree: OptionalString,
  page: OptionalString,
  profileId: OptionalString,
  waitForRegistration: z.boolean().optional(),
  activate: z.boolean().optional(),
  // Why: `activate` says the caller wants the new tab selected; `navigation` says on whose screens.
  // Absent, a paired caller means 'caller' — one device's create must not steer every other UI.
  navigation: z.enum(RUNTIME_NAVIGATION_TARGETS).optional(),
  targetGroupId: OptionalString,
  placement: BrowserPageCreationPlacement.optional(),
  // Opens the tab in a new pane split off the worktree's active pane; desktop renderer only.
  split: z.enum(BROWSER_TAB_SPLIT_DIRECTIONS).optional()
})

export const BrowserOpenUrlParams = z.object({
  url: z.url(),
  worktree: z.string().min(1)
})
