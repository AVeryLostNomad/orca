import type { translateLineWithColumns } from './wrapped-terminal-link-ranges'

export const VERTICAL_LAYOUT_FRAME_PATTERN = /[│┃║╎╏┆┇┊┋|]/
export const NON_LAYOUT_SUFFIX_PATTERN = /[^\s│┃║╎╏┆┇┊┋|]/

export type TranslatedLine = ReturnType<typeof translateLineWithColumns>

export function hasFrameAtColumn(translated: TranslatedLine, frameColumn: number): boolean {
  const frameIndex = translated.columns.indexOf(frameColumn)
  return frameIndex !== -1 && VERTICAL_LAYOUT_FRAME_PATTERN.test(translated.text[frameIndex] ?? '')
}

// Overlay rows share the frame column and inner padding; the uncovered gutter can differ.
export function findOverlayFragmentStart(
  translated: TranslatedLine,
  frameColumn: number,
  outerFrameColumn: number | null,
  framedPrefix: string
): number {
  const frameIndex = translated.columns.indexOf(frameColumn)
  if (frameIndex === -1) {
    return -1
  }
  // Table cells left of the URL: blank ones continue its wrapped cell, filled ones start a new row.
  if (
    outerFrameColumn !== null &&
    hasFrameAtColumn(translated, outerFrameColumn) &&
    NON_LAYOUT_SUFFIX_PATTERN.test(translated.text.slice(0, frameIndex))
  ) {
    return -1
  }
  const prefixEnd = frameIndex + framedPrefix.length
  return translated.text.slice(frameIndex, prefixEnd) === framedPrefix ? prefixEnd : -1
}

// TUIs resume wrapped cell text at the cell's content edge, or hang it under the scheme.
export function findCellEdgeFragmentStart(
  translated: TranslatedLine,
  frameColumn: number,
  outerFrameColumn: number | null,
  contentStartColumn: number,
  schemeColumn: number
): number {
  const frameIndex = translated.columns.indexOf(frameColumn)
  if (frameIndex === -1 || !VERTICAL_LAYOUT_FRAME_PATTERN.test(translated.text[frameIndex] ?? '')) {
    return -1
  }
  // Text in the cell to the left marks a new table row, not a wrapped continuation.
  const outerFrameIndex =
    outerFrameColumn === null ? -1 : translated.columns.indexOf(outerFrameColumn)
  if (
    outerFrameIndex !== -1 &&
    translated.text.slice(outerFrameIndex + 1, frameIndex).trim() !== ''
  ) {
    return -1
  }
  let fragmentStart = frameIndex + 1
  while (translated.text[fragmentStart] === ' ') {
    fragmentStart++
  }
  const fragmentStartColumn = translated.columns[fragmentStart]
  return fragmentStartColumn === contentStartColumn || fragmentStartColumn === schemeColumn
    ? fragmentStart
    : -1
}
