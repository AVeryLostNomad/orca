export const ORCA_BROWSER_PARTITION = 'persist:orca-browser'
// Isolated from browser tabs so VS Code's localStorage/state never collides.
export const ORCA_VSCODE_PARTITION = 'persist:orca-vscode'
// Suffixed per repo: Data Studio saves DB passwords in origin-scoped storage, so one project's stay unreachable from another's webview.
export const ORCA_DATASTUDIO_PARTITION_PREFIX = 'persist:orca-datastudio-'
