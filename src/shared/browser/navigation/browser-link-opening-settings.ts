/** auto reuses a visible browser pane and otherwise opens a tab in place; it never splits on its own. */
export type BrowserLinkOpenAs = 'auto' | 'split' | 'tab'

export const DEFAULT_BROWSER_LINK_OPEN_AS: BrowserLinkOpenAs = 'auto'

export type BrowserLinkOpeningSettings = {
  /** Links from Orca surfaces join the browser without taking focus from the pane they came from. */
  openLinksInAppInBackground?: boolean
  /** Where a link's browser tab opens; optional for profiles saved before it existed. */
  openLinksInAppPlacement?: BrowserLinkOpenAs
}

type LinkPlacementSettings =
  | Pick<BrowserLinkOpeningSettings, 'openLinksInAppPlacement'>
  | null
  | undefined

/** Always the clicked pane, even beside a visible browser. Explicit group targets stay strict. */
export function opensLinksAsTab(settings: LinkPlacementSettings): boolean {
  return settings?.openLinksInAppPlacement === 'tab'
}

/** Whether a link with no browser to join may open a split beside its pane. */
export function opensLinksInSplit(settings: LinkPlacementSettings): boolean {
  return (settings?.openLinksInAppPlacement ?? DEFAULT_BROWSER_LINK_OPEN_AS) === 'split'
}

/** Carries over the retired "Open links in a split" switch. */
export function savedLinkPlacement(
  saved: (BrowserLinkOpeningSettings & { openLinksInAppBesideSource?: boolean }) | undefined
): BrowserLinkOpenAs {
  return (
    saved?.openLinksInAppPlacement ??
    (saved?.openLinksInAppBesideSource === true ? 'split' : DEFAULT_BROWSER_LINK_OPEN_AS)
  )
}
