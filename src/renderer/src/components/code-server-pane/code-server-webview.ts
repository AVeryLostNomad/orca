import { ORCA_BROWSER_GUEST_WEB_PREFERENCES_ATTRIBUTE } from '../../../../shared/browser/guest-lifecycle/browser-guest-web-preferences'
import { ORCA_VSCODE_PARTITION } from '../../../../shared/browser/browser-session-partition'

// Keyed by code-server tab id, so the pane can re-attach the same guest
// element across re-renders. The guest is destroyed when the tab's pane
// unmounts (tab close) — persistence across tab switches instead depends on
// the pane staying mounted while its tab is open (a mount-strategy concern
// owned by the tab host, not this registry).
const codeServerWebviewRegistry = new Map<string, Electron.WebviewTag>()

// code-server resolves ?folder=/?workspace= into a vscode-remote URI path,
// which requires forward slashes and a leading slash: `C:\Users\x` must arrive
// as `/C:/Users/x` (URI.fsPath maps it back), and a WSL/UNC share
// `\\wsl.localhost\Distro\...` as `//wsl.localhost/Distro/...`. POSIX paths
// already match; idempotent for normalized input.
export function normalizeCodeServerPathParam(path: string): string {
  if (/^[A-Za-z]:[\\/]/.test(path)) {
    return `/${path.replace(/\\/g, '/')}`
  }
  if (path.startsWith('\\\\')) {
    return path.replace(/\\/g, '/')
  }
  return path
}

// When the repo pins a `.code-workspace` file, open the multi-root workspace via
// code-server's `?workspace=` param; otherwise open the worktree folder as before.
export function buildCodeServerUrl(
  port: number,
  folderPath: string,
  workspaceFilePath?: string
): string {
  if (workspaceFilePath) {
    return `http://127.0.0.1:${port}/?workspace=${encodeURIComponent(normalizeCodeServerPathParam(workspaceFilePath))}`
  }
  return `http://127.0.0.1:${port}/?folder=${encodeURIComponent(normalizeCodeServerPathParam(folderPath))}`
}

// Resolve a repo's relative `.code-workspace` setting against a worktree's
// absolute folder path. Returns undefined when unset (→ folder open). The path
// separator is inferred from the folder path so it works on any host (code-server
// is local-only, but this stays correct if that ever changes).
export function resolveWorkspaceFilePath(
  folderPath: string,
  relativeWorkspaceFile: string | undefined
): string | undefined {
  const relative = relativeWorkspaceFile?.trim().replace(/^[/\\]+/, '')
  if (!relative) {
    return undefined
  }
  const usesBackslash = folderPath.includes('\\') && !folderPath.includes('/')
  const sep = usesBackslash ? '\\' : '/'
  const base = folderPath.replace(/[/\\]+$/, '')
  const normalizedRelative = usesBackslash ? relative.replace(/\//g, '\\') : relative
  return `${base}${sep}${normalizedRelative}`
}

export function ensureCodeServerWebview({
  codeServerTabId,
  container
}: {
  codeServerTabId: string
  container: HTMLDivElement
}): { webview: Electron.WebviewTag; created: boolean } | null {
  const existing = codeServerWebviewRegistry.get(codeServerTabId)
  if (existing && existing.parentElement === container) {
    return { webview: existing, created: false }
  }
  if (existing) {
    existing.remove()
    codeServerWebviewRegistry.delete(codeServerTabId)
  }
  const webview = document.createElement('webview') as Electron.WebviewTag
  webview.setAttribute('partition', ORCA_VSCODE_PARTITION)
  webview.setAttribute('allowpopups', '')
  webview.setAttribute('webpreferences', ORCA_BROWSER_GUEST_WEB_PREFERENCES_ATTRIBUTE)
  webview.style.display = 'flex'
  webview.style.flex = '1'
  webview.style.width = '100%'
  webview.style.height = '100%'
  webview.style.border = 'none'
  // Match VS Code's own surface so no Orca chrome leaks before first paint.
  webview.style.background = '#1e1e1e'
  // Why: the guest is its own WebContents — Orca chords only work while it has
  // focus once main installs before-input-event forwarding on it.
  let lastRegisteredWebContentsId: number | null = null
  const registerGuest = (): void => {
    let webContentsId: number
    try {
      webContentsId = webview.getWebContentsId()
    } catch {
      return // not attached yet
    }
    if (webContentsId === lastRegisteredWebContentsId) {
      return
    }
    lastRegisteredWebContentsId = webContentsId
    void window.api.codeServer.registerGuest({ codeServerTabId, webContentsId })
  }
  webview.addEventListener('did-attach', registerGuest)
  // Why: a guest renderer-process swap keeps the element but changes its webContents; re-register.
  webview.addEventListener('dom-ready', registerGuest)
  codeServerWebviewRegistry.set(codeServerTabId, webview)
  container.appendChild(webview)
  return { webview, created: true }
}

export function destroyCodeServerWebview(codeServerTabId: string): void {
  const webview = codeServerWebviewRegistry.get(codeServerTabId)
  if (webview) {
    webview.remove()
    codeServerWebviewRegistry.delete(codeServerTabId)
    void window.api.codeServer.unregisterGuest({ codeServerTabId })
  }
}
