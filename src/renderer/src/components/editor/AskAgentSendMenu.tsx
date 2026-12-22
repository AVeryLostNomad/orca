import { Suspense, useCallback, useEffect, useState } from 'react'
import { Send } from 'lucide-react'
import { lazyWithRetry as lazy } from '@/app-shell/startup/lazy-with-retry'
import { useLatchedOpen } from '@/app-shell/root-surfaces/use-latched-open'
import { useAppStore } from '@/store/index'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { useLatestHandler } from '@/lib/use-latest-handler'
import { Button } from '@/components/ui/button'
import { LoadingSpinner } from '@/components/ui/LoadingSpinner'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { useTranslate } from '@/i18n/use-translate'
import { preventAgentSendTargetOutsideDismiss } from '@/components/browser-pane/annotate/delivery/prevent-agent-send-target-outside-dismiss'

const ReviewNotesSendMenuContent = lazy(() =>
  import('./review-note-delivery/ReviewNotesSendMenuContent').then((module) => ({
    default: module.ReviewNotesSendMenuContent
  }))
)

/** Agent picker for a question about selected code. Unlike review notes, the prompt is stored nowhere. */
export function AskAgentSendMenu({
  targetModeId,
  worktreeId,
  groupId,
  prompt,
  openRequest,
  onDelivered
}: {
  targetModeId: string
  worktreeId: string
  groupId: string
  prompt: string
  /** Opens the menu each time it changes; 0 until the keyboard asks. */
  openRequest: number
  onDelivered: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const [open, setOpen] = useState(false)
  const [sending, setSending] = useState(false)
  const menuMounted = useLatchedOpen(open)
  const ownsTargetMode = useAppStoreKey(
    'agentSendPopoverTargetMode',
    (mode) => mode?.id === targetModeId
  )

  const holdWhileSending = useCallback((delivered: Promise<unknown>): void => {
    setSending(true)
    void delivered.finally(() => setSending(false))
  }, [])

  const changeOpen = (nextOpen: boolean): void => {
    setOpen(nextOpen)
    if (!nextOpen) {
      useAppStore.getState().closeAgentSendPopoverTargetMode(targetModeId)
      return
    }
    useAppStore.getState().openAgentSendPopoverTargetMode({
      id: targetModeId,
      worktreeId,
      source: 'editor-selection',
      prompt,
      label: t('auto.components.editor.AskAgentSelectionPopover.scopeLabel', 'Code selection'),
      launchSource: 'notes_send',
      onPromptDelivered: onDelivered,
      onPromptHandedOff: holdWhileSending
    })
  }

  if (open && !ownsTargetMode) {
    // Another picker took over the sidebar's targets.
    setOpen(false)
  }

  const openUnlessSending = useLatestHandler(() => {
    if (!sending) {
      changeOpen(true)
    }
  })
  useEffect(() => {
    if (openRequest > 0) {
      openUnlessSending()
    }
  }, [openRequest, openUnlessSending])

  useEffect(
    () => () => useAppStore.getState().closeAgentSendPopoverTargetMode(targetModeId),
    [targetModeId]
  )

  return (
    <DropdownMenu modal={false} open={open && ownsTargetMode} onOpenChange={changeOpen}>
      <DropdownMenuTrigger asChild>
        <Button size="sm" disabled={sending}>
          {sending ? <LoadingSpinner className="size-3.5" /> : <Send className="size-3.5" />}
          {t('auto.components.editor.AskAgentSelectionPopover.send', 'Send to agent')}
        </Button>
      </DropdownMenuTrigger>
      {menuMounted ? (
        <DropdownMenuContent
          align="end"
          className="min-w-[220px]"
          onInteractOutside={preventAgentSendTargetOutsideDismiss}
          onPointerDownOutside={preventAgentSendTargetOutsideDismiss}
        >
          <Suspense fallback={null}>
            <ReviewNotesSendMenuContent
              worktreeId={worktreeId}
              groupId={groupId}
              prompt={prompt}
              onPromptDelivered={onDelivered}
              onPromptHandedOff={holdWhileSending}
            />
          </Suspense>
        </DropdownMenuContent>
      ) : null}
    </DropdownMenu>
  )
}
