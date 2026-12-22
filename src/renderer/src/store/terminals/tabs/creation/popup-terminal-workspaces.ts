// Workspace ids that exist only behind an open popup terminal. Main can record their tab but knows no such
// workspace to start it in, so the window spawns it, as it does over SSH.

const popupWorkspaceIds = new Set<string>()

export function registerPopupTerminalWorkspace(worktreeId: string): void {
  popupWorkspaceIds.add(worktreeId)
}

export function isPopupTerminalWorkspace(worktreeId: string): boolean {
  return popupWorkspaceIds.has(worktreeId)
}
