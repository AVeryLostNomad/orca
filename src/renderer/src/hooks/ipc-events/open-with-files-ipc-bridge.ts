import { openExternalPathsInActiveWorkspace } from '@/lib/external-file-open'

/** Files the OS opened with Orca, including those that arrived before this window was ready. */
export function registerOpenWithFilesIpcBridge(unsubs: (() => void)[]): void {
  const unsubscribe = window.api.ui.onOpenWithFiles?.((payload) => {
    openExternalPathsInActiveWorkspace(payload.paths, { notifyWhenNoWorkspace: true })
  })
  if (unsubscribe) {
    unsubs.push(unsubscribe)
  }
  const pending = window.api.ui.consumePendingOpenWithFiles?.()
  if (pending && typeof pending.then === 'function') {
    void pending
      .then((paths) => {
        if (paths.length > 0) {
          openExternalPathsInActiveWorkspace(paths, { notifyWhenNoWorkspace: true })
        }
      })
      .catch(() => {})
  }
}
