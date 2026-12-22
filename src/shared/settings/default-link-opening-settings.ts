import type { GlobalSettings } from './global-settings-types'
import { DEFAULT_BROWSER_LINK_OPEN_AS } from '../browser/navigation/browser-link-opening-settings'

export const DEFAULT_LINK_OPENING_SETTINGS = {
  openLinksInApp: false,
  localhostWorktreeLabelsEnabled: false,
  openLinksInAppPreferencePrompted: false,
  openLinksInAppModifierInverts: false,
  openLinksInAppInBackground: false,
  openLinksInAppPlacement: DEFAULT_BROWSER_LINK_OPEN_AS,
  terminalLinkActionPopoverEnabled: true,
  terminalLinkClickBehavior: 'actions',
  terminalUrlMiddleClickBehavior: 'open'
} satisfies Partial<GlobalSettings>
