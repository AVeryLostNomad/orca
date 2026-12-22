import { useMemo } from 'react'
import type { FileDiffMetadata, Hunk } from '@pierre/diffs'
import type { FileDiffOptions } from '@pierre/diffs/react'

function createWholeFileContextDiff(fileDiff: FileDiffMetadata): FileDiffMetadata {
  const lineCount = fileDiff.additionLines.length
  if (fileDiff.hunks.length > 0 || lineCount === 0 || fileDiff.deletionLines.length !== lineCount) {
    return fileDiff
  }
  const noEOFCRDeletions = !fileDiff.deletionLines[lineCount - 1]!.endsWith('\n')
  const contextHunk: Hunk = {
    collapsedBefore: 0,
    additionStart: 1,
    additionCount: lineCount,
    additionLines: 0,
    additionLineIndex: 0,
    deletionStart: 1,
    deletionCount: lineCount,
    deletionLines: 0,
    deletionLineIndex: 0,
    hunkContent: [
      { type: 'context', lines: lineCount, additionLineIndex: 0, deletionLineIndex: 0 }
    ],
    splitLineStart: 0,
    splitLineCount: lineCount,
    unifiedLineStart: 0,
    unifiedLineCount: lineCount,
    noEOFCRDeletions,
    noEOFCRAdditions: !fileDiff.additionLines[lineCount - 1]!.endsWith('\n')
  }
  return {
    ...fileDiff,
    hunks: [contextHunk],
    splitLineCount: lineCount,
    unifiedLineCount: lineCount
  }
}

/**
 * Gives a file without marked changes its whole text to show: always while editing, and on request
 * when read-only. Also keys each settled comparison, so Pierre restarts its edit session from it.
 */
export function useEditablePierreFileDiff<LAnnotation>(
  fileDiff: FileDiffMetadata | null,
  options: FileDiffOptions<LAnnotation, undefined>,
  edit: boolean,
  generation: number,
  showUnchangedFile = false
): { fileDiff: FileDiffMetadata | null; options: FileDiffOptions<LAnnotation, undefined> } {
  return useMemo(() => {
    const semanticFileDiff =
      fileDiff && (edit || showUnchangedFile) ? createWholeFileContextDiff(fileDiff) : fileDiff
    if (!fileDiff || !semanticFileDiff || (!edit && semanticFileDiff === fileDiff)) {
      return { fileDiff: semanticFileDiff, options }
    }
    const semanticCacheKey =
      semanticFileDiff.cacheKey ??
      `${semanticFileDiff.prevName ?? semanticFileDiff.name}:${semanticFileDiff.name}`
    const renderedFileDiff = {
      ...semanticFileDiff,
      cacheKey: `${semanticCacheKey}:semantic:${generation}`
    }
    const effectiveOptions =
      semanticFileDiff === fileDiff ? options : { ...options, expandUnchanged: true }
    return { fileDiff: renderedFileDiff, options: effectiveOptions }
  }, [edit, fileDiff, generation, options, showUnchangedFile])
}
