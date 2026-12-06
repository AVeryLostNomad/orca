export type BottomBrowserTab = {
  title: string
  url: string
}

export type BottomBrowserTabsSettings = {
  /** Pages pinned to the status bar that open as bottom browser drawers; merged with the project's orca.yaml bottomBrowserTabs. */
  bottomBrowserTabs?: BottomBrowserTab[]
}

// Bound what one config source can add to the status bar.
export const MAX_BOTTOM_BROWSER_TABS = 12

/** Only absolute http(s) pages; the drawer has no address bar to recover from anything else. */
export function normalizeBottomBrowserTabUrl(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null
  }
  try {
    const url = new URL(value.trim())
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.toString() : null
  } catch {
    return null
  }
}

function defaultTitle(url: string): string {
  return new URL(url).hostname
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/** Accepts `- https://…` or `- { title, url }` entries; drops invalid ones and duplicate URLs. */
export function normalizeBottomBrowserTabs(value: unknown): BottomBrowserTab[] {
  if (!Array.isArray(value)) {
    return []
  }
  const seen = new Set<string>()
  const tabs: BottomBrowserTab[] = []
  for (const entry of value) {
    if (tabs.length >= MAX_BOTTOM_BROWSER_TABS) {
      break
    }
    const record = isPlainRecord(entry) ? entry : null
    const url = normalizeBottomBrowserTabUrl(record ? record.url : entry)
    if (!url || seen.has(url)) {
      continue
    }
    seen.add(url)
    const rawTitle = record && typeof record.title === 'string' ? record.title.trim() : ''
    tabs.push({ title: rawTitle.slice(0, 80) || defaultTitle(url), url })
  }
  return tabs
}

/** Settings tabs first, then the project's orca.yaml tabs; a URL shown once. */
export function mergeBottomBrowserTabs(
  settingsTabs: readonly BottomBrowserTab[],
  yamlTabs: readonly BottomBrowserTab[]
): BottomBrowserTab[] {
  return normalizeBottomBrowserTabs([...settingsTabs, ...yamlTabs])
}
