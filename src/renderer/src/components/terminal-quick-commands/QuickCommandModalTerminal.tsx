import { Suspense } from 'react'
import { lazyWithRetry } from '@/app-shell/startup/lazy-with-retry'
import { Dialog } from '@/components/ui/dialog'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { appStoreActions } from '@/store/actions'

// Lazy: the terminal pane and xterm must stay out of the boot graph.
const QuickCommandModalTerminalContent = lazyWithRetry(
  () => import('./QuickCommandModalTerminalContent')
)

/**
 * Modal host for `mode: 'modal'` quick commands: an ephemeral terminal over the
 * workspace whose shell exits with its one command, then waits for any key so
 * its output stays scrollable and selectable until dismissed.
 *
 * The backing tab lives under `<realWorkspaceId>::workspace:<uuid>` rather than
 * the real workspace id: no workspace surface renders that key (no tab-bar
 * entry, no double TerminalPane mount, dropped at session hydration), while the
 * real-id prefix keeps repo-based routing (SSH connection, execution host,
 * runtime env) and main's filesystem cwd anchoring identical to a normal tab.
 */
export function QuickCommandModalTerminal(): React.JSX.Element {
  const request = useAppStoreKey('quickCommandModal')
  const closeQuickCommandModal = appStoreActions.closeQuickCommandModal

  return (
    <Dialog
      open={request !== null}
      onOpenChange={(open) => {
        if (!open) {
          closeQuickCommandModal()
        }
      }}
    >
      {request ? (
        <Suspense fallback={null}>
          <QuickCommandModalTerminalContent
            key={request.requestId}
            request={request}
            onClose={closeQuickCommandModal}
          />
        </Suspense>
      ) : null}
    </Dialog>
  )
}
