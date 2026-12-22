import type { ExecutionHostId } from '../../../../../../shared/execution-host/execution-host'

export type FileExplorerOperationOwner =
  | { kind: 'local' }
  | { kind: 'ssh'; connectionId: string }
  | {
      kind: 'runtime'
      environmentId: string
      executionHostId: ExecutionHostId
      /** An agent's folder shared with this account: read here, changed only by its owner. */
      readOnly?: true
    }
  | { kind: 'unresolved' }

/** Whether files under `owner` are only read here: no new, rename, move, delete or save. */
export function fileExplorerOwnerReadOnly(owner: FileExplorerOperationOwner | undefined): boolean {
  return owner?.kind === 'runtime' && owner.readOnly === true
}

export type TreeNode = {
  name: string
  path: string
  relativePath: string
  isDirectory: boolean
  isSymlink?: boolean
  depth: number
  /** Listed through a folder link that leads out of the project, so it opens by absolute path. */
  outsideProject?: true
  /** Host snapshot that produced this node. Destructive actions fail closed without it. */
  operationOwner?: FileExplorerOperationOwner
}
