import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { FileTreeRenameEvent, FileTreeRenamingItem } from '@pierre/trees'
import { createExplorerEntryOnDisk } from './file-explorer-create-entry'
import { getCreatePlaceholderRelativePath } from './file-explorer-create-placeholder'
import {
  normalizeTreeRelativePath,
  toWorktreeRelativePath,
  treePathToAbsolute
} from './file-explorer-tree-relative-paths'
import type { FileExplorerTreeFileMutation } from './file-explorer-tree-watch-mutations'
import type { FileExplorerOperationOwner } from './file-explorer/tree/file-explorer-types'
import type { FileTreeModelLike } from './file-tree-model-like'

type PendingCreate = {
  kind: 'file' | 'folder'
  placeholderRelativePath: string
  /** The rename input rendered at least once; only then can silence mean "committed unchanged". */
  inputSeen: boolean
}

type UseFileTreeCreateParams = {
  model: FileTreeModelLike | null
  activeWorktreeId: string | null
  worktreePath: string | null
  /** Directory tree paths are relative to (the worktree, or its display scope). */
  treeRootPath: string | null
  operationOwner: FileExplorerOperationOwner | undefined
  refreshFileList: () => void
  refreshDir: (dirPath: string) => Promise<void>
  applyExternalFileMutations: (mutations: readonly FileExplorerTreeFileMutation[]) => void
}

export type FileTreeCreateApi = {
  /** Add a placeholder in parentAbsoluteDir and hand it to the tree's inline rename. */
  startNew: (kind: 'file' | 'folder', parentAbsoluteDir: string) => void
  /** True while a create placeholder is being named. */
  isCreatePending: boolean
  /** Rejects renames of other rows while a create placeholder is pending. */
  canRename: (item: FileTreeRenamingItem) => boolean
  /** Returns true when the rename commit belonged to a create placeholder. */
  handleRenameCommit: (event: FileTreeRenameEvent) => boolean
}

/** Detect the tree's inline rename editor through the host's open shadow root. */
export function isFileTreeRenameInputActive(model: FileTreeModelLike | null): boolean {
  const container = model?.getFileTreeContainer()
  return Boolean(container?.shadowRoot?.querySelector('input[data-item-rename-input]'))
}

/**
 * Create-via-rename: add a collision-free placeholder, start the library's
 * inline rename with removeIfCanceled, and create the entry on disk when the
 * rename commits (including a commit that keeps the placeholder name).
 */
export function useFileTreeCreate({
  model,
  activeWorktreeId,
  worktreePath,
  treeRootPath,
  operationOwner,
  refreshFileList,
  refreshDir,
  applyExternalFileMutations
}: UseFileTreeCreateParams): FileTreeCreateApi {
  const [pending, setPending] = useState<PendingCreate | null>(null)
  const pendingRef = useRef(pending)
  useLayoutEffect(() => {
    pendingRef.current = pending
  })

  const commitCreate = useCallback(
    (kind: 'file' | 'folder', destinationRelativePath: string) => {
      if (!activeWorktreeId || !worktreePath || !treeRootPath || !model) {
        return
      }
      const treeRelative = normalizeTreeRelativePath(destinationRelativePath)
      const fullPath = treePathToAbsolute(treeRootPath, treeRelative)
      const relative = toWorktreeRelativePath(fullPath, worktreePath)
      void (async () => {
        const created = await createExplorerEntryOnDisk({
          worktreeId: activeWorktreeId,
          worktreePath,
          fullPath,
          relativePath: relative,
          kind,
          operationOwner,
          refreshDir
        })
        if (created) {
          // Why: the model already holds the committed entry; this records it
          // in the flat cache so filter-driven resets keep it alive.
          applyExternalFileMutations([
            { kind: 'create', relativePath: relative, isDirectory: kind === 'folder' }
          ])
        } else {
          const canonical = kind === 'folder' ? `${treeRelative}/` : treeRelative
          if (model.getItem(treeRelative)) {
            try {
              model.remove(canonical, { recursive: true })
            } catch {
              refreshFileList()
            }
          }
        }
      })()
    },
    [
      activeWorktreeId,
      applyExternalFileMutations,
      model,
      operationOwner,
      refreshDir,
      refreshFileList,
      treeRootPath,
      worktreePath
    ]
  )

  const startNew = useCallback(
    (kind: 'file' | 'folder', parentAbsoluteDir: string) => {
      if (!model || !treeRootPath || pendingRef.current) {
        return
      }
      const parentRelative = toWorktreeRelativePath(parentAbsoluteDir, treeRootPath)
      const placeholder = getCreatePlaceholderRelativePath(parentRelative, (candidate) =>
        Boolean(model.getItem(candidate))
      )
      if (!placeholder) {
        return
      }
      const canonical = kind === 'folder' ? `${placeholder}/` : placeholder
      try {
        model.add(canonical)
      } catch {
        return
      }
      if (model.startRenaming(canonical, { removeIfCanceled: true })) {
        setPending({ kind, placeholderRelativePath: placeholder, inputSeen: false })
      } else {
        try {
          model.remove(canonical, { recursive: true })
        } catch {
          refreshFileList()
        }
      }
    },
    [model, refreshFileList, treeRootPath]
  )

  const canRename = useCallback((item: FileTreeRenamingItem): boolean => {
    const current = pendingRef.current
    if (!current) {
      return true
    }
    return normalizeTreeRelativePath(item.path) === current.placeholderRelativePath
  }, [])

  const handleRenameCommit = useCallback(
    (event: FileTreeRenameEvent): boolean => {
      const current = pendingRef.current
      if (
        !current ||
        normalizeTreeRelativePath(event.sourcePath) !== current.placeholderRelativePath
      ) {
        return false
      }
      setPending(null)
      pendingRef.current = null
      commitCreate(current.kind, event.destinationPath)
      return true
    },
    [commitCreate]
  )

  // Why: committing the placeholder without editing its name fires no rename
  // event and no mutation; detect the rename editor unmounting instead.
  useEffect(() => {
    if (!model || !pending) {
      return
    }
    let frame: number | null = null
    const check = (): void => {
      frame = null
      const current = pendingRef.current
      if (!current) {
        return
      }
      if (isFileTreeRenameInputActive(model)) {
        if (!current.inputSeen) {
          current.inputSeen = true
        }
        return
      }
      if (!current.inputSeen) {
        return
      }
      setPending(null)
      pendingRef.current = null
      if (model.getItem(current.placeholderRelativePath)) {
        commitCreate(current.kind, current.placeholderRelativePath)
      }
      // Why: a missing placeholder means the rename canceled and the library
      // already removed it (removeIfCanceled) — nothing to clean up.
    }
    const unsubscribe = model.subscribe(() => {
      if (frame === null) {
        frame = requestAnimationFrame(check)
      }
    })
    // Why: cover ends that emit no model event (blur commit with no change).
    const interval = window.setInterval(check, 300)
    return () => {
      unsubscribe()
      window.clearInterval(interval)
      if (frame !== null) {
        cancelAnimationFrame(frame)
      }
    }
  }, [commitCreate, model, pending])

  return { startNew, isCreatePending: pending !== null, canRename, handleRenameCommit }
}
