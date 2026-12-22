import type { TreeNode } from '../tree/file-explorer-types'
import { formatClipboardFilePath } from '@/lib/clipboard/clipboard-file-path'
import type { LocalPathOpenOwner } from '@/lib/files/os-open/local-path-open-guard'

export function isFileExplorerSecondaryClick(
  event: Pick<MouseEvent, 'button' | 'ctrlKey'>,
  isMac = typeof navigator !== 'undefined' && navigator.userAgent.includes('Mac')
): boolean {
  return event.button !== 0 || (isMac && event.ctrlKey)
}

export function formatFileExplorerPathsForClipboard(
  nodes: readonly TreeNode[],
  pathKind: 'absolute' | 'relative',
  owner: LocalPathOpenOwner
): string {
  return nodes
    .map((node) =>
      // The workspace root's relative path is empty; '.' is the usable spelling of it.
      pathKind === 'absolute' ? formatClipboardFilePath(node.path, owner) : node.relativePath || '.'
    )
    .join('\n')
}
