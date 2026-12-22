import { useEffect, useRef, type RefObject } from 'react'
import type { DiffLineAnnotation } from '@pierre/diffs/react'
import type { GitHubImageIntake } from '@/components/github/use-github-image-uploads'
import type { DecoratedDiffComment } from '../diff-comments/decorated-diff-comment'
import type { DiffCommentLineTarget } from '../diff-comments/diff-comment-line-range'
import { useActiveEditorTransientDraft } from '../diff-comments/active-diff-comment-drafts'
import { DiffCommentCard } from '../diff-comments/DiffCommentCard'
import { DiffCommentDraftCard } from '../diff-comments/DiffCommentDraftCard'

export type PierreDiffAnnotationData =
  | { kind: 'comment'; comment: DecoratedDiffComment }
  | { kind: 'draft'; draft: DiffCommentLineTarget }

/** Notes and the draft composer always anchor to the modified side ('additions'). */
export function buildPierreDiffAnnotations(
  comments: readonly DecoratedDiffComment[],
  draft: DiffCommentLineTarget | null
): DiffLineAnnotation<PierreDiffAnnotationData>[] {
  const annotations: DiffLineAnnotation<PierreDiffAnnotationData>[] = comments.map((comment) => ({
    side: 'additions',
    lineNumber: comment.lineNumber,
    metadata: { kind: 'comment', comment }
  }))
  if (draft) {
    annotations.push({
      side: 'additions',
      lineNumber: draft.lineNumber,
      metadata: { kind: 'draft', draft }
    })
  }
  return annotations
}

export function PierreDiffDraftAnnotation({
  draft,
  bodyRef,
  submitLabel,
  placeholder,
  imageUploadAddress,
  onCancel,
  onSubmit
}: {
  draft: DiffCommentLineTarget
  /** Outlives this card: Pierre re-creates it when notes above the draft are added or removed. */
  bodyRef: RefObject<string>
  submitLabel?: string
  placeholder?: string
  imageUploadAddress?: GitHubImageIntake['address']
  onCancel: () => void
  onSubmit: (body: string) => Promise<boolean>
}): React.JSX.Element {
  const rootRef = useRef<HTMLDivElement | null>(null)
  useActiveEditorTransientDraft(true, rootRef)
  useEffect(() => {
    // Pierre gives the annotation its row after React commits; until then it cannot take focus.
    const frame = requestAnimationFrame(() => {
      rootRef.current?.querySelector('textarea')?.focus({ preventScroll: true })
    })
    return () => cancelAnimationFrame(frame)
  }, [])
  return (
    <div ref={rootRef} className="orca-diff-comment-inline">
      <DiffCommentDraftCard
        lineNumber={draft.lineNumber}
        startLine={draft.startLine}
        imageUploadAddress={imageUploadAddress}
        placeholder={placeholder}
        submitLabel={submitLabel}
        initialBody={bodyRef.current}
        onBodyChange={(body) => {
          bodyRef.current = body
        }}
        onCancel={onCancel}
        onSubmit={onSubmit}
      />
    </div>
  )
}

export function PierreDiffCommentAnnotation({
  comment,
  headerActions,
  onDeleteComment,
  onUpdateComment
}: {
  comment: DecoratedDiffComment
  headerActions?: React.ReactNode
  onDeleteComment?: (id: string) => void
  onUpdateComment?: (id: string, body: string) => Promise<boolean>
}): React.JSX.Element {
  return (
    <div data-diff-comment-id={comment.id} className="orca-diff-comment-inline">
      <DiffCommentCard
        lineNumber={comment.lineNumber}
        startLine={comment.startLine}
        body={comment.body}
        sentAt={comment.sentAt}
        author={comment.author}
        createdAtLabel={comment.createdAtLabel}
        url={comment.url}
        headerActions={headerActions}
        onDelete={
          onDeleteComment && comment.canDelete !== false
            ? () => onDeleteComment(comment.id)
            : undefined
        }
        onSubmitEdit={
          onUpdateComment && comment.canEdit !== false
            ? (body) => onUpdateComment(comment.id, body)
            : undefined
        }
      />
    </div>
  )
}
