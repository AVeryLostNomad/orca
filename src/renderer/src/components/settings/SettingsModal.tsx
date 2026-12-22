import type React from 'react'
import { Suspense, useEffect } from 'react'
import { lazyWithPreload } from '@/app-shell/startup/lazy-with-retry'
import { scheduleAfterInputQuiet } from '@/lib/window-activity/input-quiet-scheduler'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { useTranslate } from '@/i18n/use-translate'
import { Dialog, DialogContent, DialogTitle } from '../ui/dialog'
import { markSettingsModalEscapePrevented, requestSettingsModalClose } from './settings-modal-close'

const Settings = lazyWithPreload(() => import('./Settings'))

export function SettingsModal(): React.JSX.Element | null {
  const t = useTranslate()
  const settingsOpen = useAppStoreKey('settingsOpen')
  // Why: the Settings chunk imports every pane; fetch it once startup settles so the first open does not suspend.
  useEffect(
    () =>
      scheduleAfterInputQuiet(Settings.preload, {
        delayMs: 3_000,
        quietMs: 500,
        idleTimeoutMs: 2_000,
        maxWaitMs: 10_000
      }),
    []
  )

  return (
    <Dialog
      open={settingsOpen}
      onOpenChange={(open) => {
        if (!open) {
          void requestSettingsModalClose()
        }
      }}
    >
      <DialogContent
        data-settings-modal-root
        data-main-settings=""
        showCloseButton={false}
        // Why: the shared 200ms zoom/fade made Settings feel slow to open regardless of render cost.
        className="flex h-[90vh] w-[90vw] max-w-[90vw] flex-row gap-0 overflow-hidden p-0 sm:max-w-[90vw] max-md:h-dvh max-md:w-screen max-md:max-w-none max-md:rounded-none data-[state=closed]:animate-none data-[state=open]:animate-none"
        overlayClassName="data-[state=closed]:animate-none data-[state=open]:animate-none"
        // Why: SettingsSidebar's searchAutoFocus owns entry focus (deep links suppress it).
        onOpenAutoFocus={(e) => e.preventDefault()}
        // Why: Settings' document-level handler owns Escape (nested-overlay
        // detection, editable-target deferral, shortcuts double-esc, discard guard).
        onEscapeKeyDown={(e) => {
          markSettingsModalEscapePrevented(e)
          e.preventDefault()
        }}
        onPointerDownOutside={(e) => {
          e.preventDefault()
          void requestSettingsModalClose()
        }}
        // Why: a closing dropdown (e.g. sidebar "Project Settings") returns
        // focus to its trigger after this dialog opens; that focus-outside
        // must not dismiss the freshly opened modal.
        onFocusOutside={(e) => e.preventDefault()}
      >
        <DialogTitle className="sr-only">
          {t('auto.components.settings.SettingsModal.title', 'Settings')}
        </DialogTitle>
        <Suspense fallback={null}>{settingsOpen ? <Settings /> : null}</Suspense>
      </DialogContent>
    </Dialog>
  )
}
