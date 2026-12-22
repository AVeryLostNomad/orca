import type { FileContents } from '@pierre/diffs/react'
import { getDiffContentSignature } from '../editor/diff/sections/diff-content-signature'
import type { GitDiffTextResult } from '../../../../shared/git/diff/git-diff-compare-types'
import { hasByteOrderMark, withoutByteOrderMark } from '../../../../shared/text/byte-order-mark'

export type PierreDiffFileSource = {
  originalContent: string
  modifiedContent: string
  originalReadState?: GitDiffTextResult['originalReadState']
  modifiedReadState?: GitDiffTextResult['modifiedReadState']
  relativePath: string
  /** Pre-rename path for the old side, when the change is a rename. */
  oldRelativePath?: string
  /** Namespaces cacheKey so identical content in different tabs still dedupes safely. */
  cacheScope: string
}

/**
 * Adapt Orca's whole-file before/after diff payload (GitDiffTextResult) to the
 * @pierre/diffs input shape. The library computes the diff client-side.
 */
export function buildPierreDiffFileInput(source: PierreDiffFileSource): {
  oldFile: FileContents | null
  newFile: FileContents | null
} {
  // Monaco holds a file's text without its BOM, so a BOM both sides share would shift line 1's columns.
  const shareBom =
    hasByteOrderMark(source.originalContent) && hasByteOrderMark(source.modifiedContent)
  const originalContent = shareBom
    ? withoutByteOrderMark(source.originalContent)
    : source.originalContent
  const modifiedContent = shareBom
    ? withoutByteOrderMark(source.modifiedContent)
    : source.modifiedContent
  return {
    oldFile:
      source.originalReadState === 'absent'
        ? null
        : {
            name: source.oldRelativePath ?? source.relativePath,
            contents: originalContent,
            cacheKey: `${source.cacheScope}:old:${getDiffContentSignature(originalContent)}`
          },
    newFile:
      source.modifiedReadState === 'absent'
        ? null
        : {
            name: source.relativePath,
            contents: modifiedContent,
            cacheKey: `${source.cacheScope}:new:${getDiffContentSignature(modifiedContent)}`
          }
  }
}
