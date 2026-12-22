import React, { useEffect, useId, useRef, useState } from 'react'
import { useAppStoreEntry } from '@/store/use-app-store-keys'
import { useLatestHandler } from '@/lib/use-latest-handler'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { buildNotesSendTargetModeId } from './review-note-delivery/NotesSendMenu'
import { AskAgentSendMenu } from './AskAgentSendMenu'
import { buildEditorSelectionAgentPrompt } from './editor-selection-agent-prompt'
import type { MonacoMarkdownSelectionAnnotationTarget } from './markdown-source-tools/monaco/monaco-markdown-selection-annotation'

type AskAgentSelectionPopoverProps = {
  target: MonacoMarkdownSelectionAnnotationTarget
  worktreeId: string
  relativePath: string
  language: string
  onClose: () => void
}

export function AskAgentSelectionPopover({
  target,
  worktreeId,
  relativePath,
  language,
  onClose
}: AskAgentSelectionPopoverProps): React.JSX.Element {
  const t = useTranslate()
  const groupId = useAppStoreEntry('activeGroupIdByWorktree', worktreeId) ?? worktreeId
  const [question, setQuestion] = useState('')
  const [openRequest, setOpenRequest] = useState(0)
  const popoverRef = useRef<HTMLDivElement | null>(null)
  const close = useLatestHandler(onClose)
  const dismiss = useLatestHandler(() => {
    if (!/\S/u.test(question)) {
      onClose()
    }
  })
  const labelId = useId()

  const startLine = target.startLine ?? target.lineNumber
  const endLine = target.lineNumber
  const prompt = buildEditorSelectionAgentPrompt({
    question,
    relativePath,
    startLine,
    endLine,
    language,
    selectedText: target.selectedText
  })

  // Why: Monaco doesn't bubble React clicks, so outside-dismiss needs a
  // document-level listener; a typed question soft-blocks the dismissal.
  useEffect(() => {
    const onDocumentMouseDown = (event: MouseEvent): void => {
      if (!popoverRef.current || popoverRef.current.contains(event.target as Node)) {
        return
      }
      // The send dropdown renders in a portal outside the popover subtree.
      if (event.target instanceof Element && event.target.closest('[role="menu"]')) {
        return
      }
      dismiss()
    }
    document.addEventListener('mousedown', onDocumentMouseDown)
    return () => document.removeEventListener('mousedown', onDocumentMouseDown)
  }, [dismiss])

  const autoResize = (el: HTMLTextAreaElement): void => {
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 240)}px`
  }

  return (
    <div
      ref={popoverRef}
      className="orca-diff-comment-popover"
      style={{
        top: `${Math.max(4, target.top)}px`,
        ...(target.left == null ? {} : { left: `${target.left}px` })
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby={labelId}
      onMouseDown={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
    >
      <div className="orca-diff-comment-content-col" style={{ gap: '8px' }}>
        <div id={labelId} className="orca-diff-comment-popover-label">
          {endLine !== startLine
            ? t(
                'auto.components.editor.AskAgentSelectionPopover.titleRange',
                'Ask agent about lines {{value0}}-{{value1}}',
                { value0: startLine, value1: endLine }
              )
            : t(
                'auto.components.editor.AskAgentSelectionPopover.titleLine',
                'Ask agent about line {{value0}}',
                { value0: endLine }
              )}
        </div>
        <textarea
          ref={(textarea) => textarea?.focus()}
          className="orca-diff-comment-popover-textarea"
          placeholder={t(
            'auto.components.editor.AskAgentSelectionPopover.placeholder',
            'Ask a question about this code (optional)'
          )}
          value={question}
          onChange={(event) => {
            setQuestion(event.target.value)
            autoResize(event.currentTarget)
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault()
              onClose()
              return
            }
            if (event.key === 'Enter' && !event.nativeEvent.isComposing && !event.shiftKey) {
              event.preventDefault()
              setOpenRequest((request) => request + 1)
            }
          }}
          rows={2}
        />
        <div className="orca-diff-comment-popover-footer">
          <Button variant="ghost" size="sm" onClick={onClose}>
            {t('auto.components.editor.AskAgentSelectionPopover.cancel', 'Cancel')}
          </Button>
          <AskAgentSendMenu
            targetModeId={buildNotesSendTargetModeId([
              'editor-selection',
              worktreeId,
              relativePath,
              String(startLine),
              String(endLine)
            ])}
            worktreeId={worktreeId}
            groupId={groupId}
            prompt={prompt}
            openRequest={openRequest}
            onDelivered={close}
          />
        </div>
      </div>
    </div>
  )
}
