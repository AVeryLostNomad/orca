import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from 'react'
import type { FileDiffProps } from '@pierre/diffs/react'
import { Plus } from 'lucide-react'
import { toast } from 'sonner'
import { useTranslate } from '@/i18n/use-translate'
import type { GitHubImageIntake } from '@/components/github/use-github-image-uploads'
import { isDiffComment } from '@/lib/source-control/review/comments/diff-comment-compat'
import {
  NO_RESOURCE_EVIDENCE,
  type WorkspaceCopySource
} from '@/lib/workspace/ownership/workspace-copy-owner'
import { lazyWorktreeHostFoldsUnicodeSpellings } from '@/runtime/hosts/platform/worktree-host-folds-unicode-spellings'
import { appStoreActions } from '@/store/actions'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { pathSpellingMatcher } from '../../../../shared/git/status/git-path-decoration'
import type { DecoratedDiffComment } from '../diff-comments/decorated-diff-comment'
import type { DiffCommentLineTarget } from '../diff-comments/diff-comment-line-range'
import { getSingleCommentSendScopes } from '../diff-comments/diff-comment-zone-card'
import {
  useDiffCommentView,
  useOwnedDiffCommentTarget
} from '../diff-comments/use-diff-comment-owner'
import { NotesSendMenu } from '../editor/review-note-delivery/NotesSendMenu'
import {
  buildPierreDiffAnnotations,
  PierreDiffCommentAnnotation,
  PierreDiffDraftAnnotation,
  type PierreDiffAnnotationData
} from './pierre-diff-comment-annotations'

type PierreDiffNotesProps = Required<
  Pick<FileDiffProps<PierreDiffAnnotationData, undefined>, 'lineAnnotations' | 'renderAnnotation'>
> &
  Pick<FileDiffProps<PierreDiffAnnotationData, undefined>, 'renderGutterUtility'>

/** Marks a note as being saved until `save` settles, even when it throws. */
async function saveWhileSubmitting(
  submittingRef: RefObject<boolean>,
  save: () => Promise<boolean>
): Promise<boolean> {
  submittingRef.current = true
  try {
    return await save()
  } finally {
    submittingRef.current = false
  }
}

/** Saved notes, the draft composer and the gutter button of one file's diff. */
export function usePierreDiffNotes({
  path,
  worktreeId,
  noteSource = NO_RESOURCE_EVIDENCE,
  inlineComments,
  commentableLineNumbers,
  onAddComment,
  addLabel,
  addPlaceholder,
  imageUploadAddress,
  containerRef
}: {
  path: string
  worktreeId?: string
  noteSource?: WorkspaceCopySource
  /** Replaces the worktree's own notes, e.g. with a pull request's review comments. */
  inlineComments?: readonly DecoratedDiffComment[]
  commentableLineNumbers?: readonly number[]
  /** Replaces saving to the worktree's notes. */
  onAddComment?: (comment: DiffCommentLineTarget & { body: string }) => Promise<boolean>
  addLabel?: string
  addPlaceholder?: string
  imageUploadAddress?: GitHubImageIntake['address']
  containerRef: RefObject<HTMLElement | null>
}): {
  canComment: boolean
  /** Opens the composer for the editor's selection; false when this diff cannot take a note there. */
  addNoteAtSelection: (target: DiffCommentLineTarget) => boolean
  fileDiffProps: PierreDiffNotesProps
} {
  const t = useTranslate()
  const { owner, comments: worktreeComments } = useDiffCommentView(worktreeId, noteSource)
  const activeGroupId = useAppStoreKey('activeGroupIdByWorktree', (groups) =>
    worktreeId ? (groups[worktreeId] ?? worktreeId) : ''
  )
  const [draft, setDraft, draftOwnerRef] = useOwnedDiffCommentTarget<DiffCommentLineTarget>(
    worktreeId,
    noteSource
  )
  const draftRef = useRef(draft)
  useLayoutEffect(() => {
    draftRef.current = draft
  })
  const draftBodyRef = useRef('')
  const submittingRef = useRef(false)

  const comments = useMemo((): readonly DecoratedDiffComment[] => {
    if (inlineComments) {
      return inlineComments
    }
    const matchesPath = pathSpellingMatcher(
      path,
      lazyWorktreeHostFoldsUnicodeSpellings(worktreeId ?? null)
    )
    return (worktreeComments ?? []).filter(
      (comment) => isDiffComment(comment) && matchesPath(comment.filePath)
    )
  }, [inlineComments, path, worktreeComments, worktreeId])
  const lineAnnotations = useMemo(
    () => buildPierreDiffAnnotations(comments, draft),
    [comments, draft]
  )

  const canComment = onAddComment !== undefined || owner !== null
  const openDraft = useCallback(
    (target: DiffCommentLineTarget): boolean => {
      if (
        !canComment ||
        (commentableLineNumbers && !commentableLineNumbers.includes(target.lineNumber))
      ) {
        return false
      }
      // A note being saved keeps its composer until the save settles, so its text is never lost.
      if (submittingRef.current) {
        return true
      }
      if (draftRef.current) {
        // Moving the open composer keeps its text and the copy it was opened for.
        setDraft(() => target)
      } else {
        draftBodyRef.current = ''
        setDraft(target)
      }
      return true
    },
    [canComment, commentableLineNumbers, setDraft]
  )
  // An open composer keeps the chord; reopening at the caret would move the user's draft.
  const addNoteAtSelection = useCallback(
    (target: DiffCommentLineTarget) => draftRef.current !== null || openDraft(target),
    [openDraft]
  )

  const submitDraft = (target: DiffCommentLineTarget, body: string): Promise<boolean> =>
    saveWhileSubmitting(submittingRef, async () => {
      if (onAddComment) {
        const added = await onAddComment({ ...target, body })
        if (added) {
          setDraft(null)
        }
        return added
      }
      const draftOwner = draftOwnerRef.current
      const added =
        draftOwner && worktreeId
          ? await appStoreActions.addDiffComment(draftOwner, {
              ...target,
              worktreeId,
              filePath: path,
              source: 'diff',
              body,
              side: 'modified'
            })
          : null
      if (added) {
        setDraft(null)
        return true
      }
      toast.error(t('auto.components.editor.diffCommentSaveFailed', 'Failed to save comment'))
      return false
    })

  const scrollToDiffCommentId = useAppStoreKey('scrollToDiffCommentId')
  // Why: annotations are slotted light-DOM children, so pending comment scrolls
  // resolve with a plain querySelector instead of Monaco view-zone bookkeeping.
  useEffect(() => {
    if (
      !scrollToDiffCommentId ||
      !worktreeId ||
      !comments.some((comment) => comment.id === scrollToDiffCommentId)
    ) {
      return
    }
    const frame = requestAnimationFrame(() => {
      containerRef.current
        ?.querySelector(`[data-diff-comment-id="${CSS.escape(scrollToDiffCommentId)}"]`)
        ?.scrollIntoView({ block: 'center' })
      appStoreActions.setScrollToDiffCommentId(null)
    })
    return () => cancelAnimationFrame(frame)
  }, [scrollToDiffCommentId, comments, worktreeId, containerRef])

  const renderSendMenu = (comment: DecoratedDiffComment): React.ReactNode => {
    if (!worktreeId || comment.author !== undefined) {
      return null
    }
    const scopeLabel = t(
      'auto.components.diff.comments.useDiffCommentDecorator.995fa28b50',
      'This note'
    )
    return (
      <NotesSendMenu
        owner={owner}
        worktreeId={worktreeId}
        groupId={activeGroupId}
        modeIdParts={['diff-comment-note', worktreeId, path, comment.id]}
        scopes={getSingleCommentSendScopes(comment)}
        targetModeLabel={scopeLabel}
        triggerClassName="orca-diff-comment-edit"
        disabledTooltip={t(
          'auto.components.diff.comments.diffCommentZoneCard.noteAlreadySent',
          'Note already sent'
        )}
        onDelivered={(notes) =>
          void (owner && appStoreActions.clearDeliveredDiffComments(owner, notes))
        }
      />
    )
  }

  return {
    canComment,
    addNoteAtSelection,
    fileDiffProps: {
      lineAnnotations,
      renderAnnotation: ({ metadata }) =>
        metadata.kind === 'draft' ? (
          <PierreDiffDraftAnnotation
            key="draft"
            draft={metadata.draft}
            bodyRef={draftBodyRef}
            submitLabel={addLabel}
            placeholder={addPlaceholder}
            imageUploadAddress={imageUploadAddress}
            onCancel={() => setDraft(null)}
            onSubmit={(body) => submitDraft(metadata.draft, body)}
          />
        ) : (
          <PierreDiffCommentAnnotation
            key={metadata.comment.id}
            comment={metadata.comment}
            headerActions={renderSendMenu(metadata.comment)}
            onDeleteComment={
              owner ? (id) => void appStoreActions.deleteDiffComment(owner, id) : undefined
            }
            onUpdateComment={
              owner ? (id, body) => appStoreActions.updateDiffComment(owner, id, body) : undefined
            }
          />
        ),
      renderGutterUtility: canComment
        ? (getHoveredLine) => (
            <button
              type="button"
              aria-label={
                addLabel ??
                t('auto.components.pierreDiff.PierreDiffSectionFile.addNote', 'Add note')
              }
              // Above the line number, which Pierre stacks over the button and which would take its clicks.
              className="relative z-10 flex size-4 cursor-pointer items-center justify-center rounded-sm bg-primary text-primary-foreground shadow-sm"
              onClick={() => {
                const hovered = getHoveredLine()
                // Notes anchor to the modified side only (DiffComment.side is always 'modified').
                if (hovered && hovered.side !== 'deletions') {
                  openDraft({ lineNumber: hovered.lineNumber })
                }
              }}
            >
              <Plus className="size-3" />
            </button>
          )
        : undefined
    }
  }
}
