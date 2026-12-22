import type { FileExplorerTreeFileMutation } from './file-explorer-tree-watch-mutations'

/** Direct child of `prefix` → its first segment; deeper descendant → null; anything else → undefined. */
function directChildName(file: string, prefix: string): string | null | undefined {
  if (!file.startsWith(prefix) || file.length === prefix.length) {
    return undefined
  }
  const slash = file.indexOf('/', prefix.length)
  return slash === -1 || slash === file.length - 1 ? file.slice(prefix.length) : null
}

export type DirListingMerge = {
  files: string[]
  /** Tree mutations that turn the previous children into the new ones. */
  mutations: FileExplorerTreeFileMutation[]
  /** Child directories that vanished (or became files); their loaded state is stale. */
  removedDirs: string[]
}

/** Replace one directory's direct children in O(files); surviving child dirs keep their loaded descendants. */
export function mergeDirListing(
  files: readonly string[],
  dirRel: string,
  childPaths: readonly string[]
): DirListingMerge {
  const prefix = dirRel ? `${dirRel}/` : ''
  const nextChildren = new Set(childPaths)
  const presentChildren = new Set<string>()
  const removedDirs: string[] = []
  const removedDirPrefixes = new Set<string>()
  const mutations: FileExplorerTreeFileMutation[] = []
  for (const file of files) {
    if (directChildName(file, prefix) == null) {
      continue
    }
    if (nextChildren.has(file)) {
      presentChildren.add(file)
      continue
    }
    const isDirectory = file.endsWith('/')
    const relativePath = isDirectory ? file.slice(0, -1) : file
    mutations.push({ kind: 'delete', relativePath, isDirectory })
    if (isDirectory) {
      removedDirs.push(relativePath)
      removedDirPrefixes.add(file)
    }
  }

  const result: string[] = []
  for (const file of files) {
    const child = directChildName(file, prefix)
    if (child === undefined) {
      result.push(file)
    } else if (child === null) {
      const childDir = file.slice(0, file.indexOf('/', prefix.length) + 1)
      if (!removedDirPrefixes.has(childDir)) {
        result.push(file)
      }
    } else if (nextChildren.has(file)) {
      result.push(file)
    }
  }
  for (const child of childPaths) {
    if (!presentChildren.has(child)) {
      result.push(child)
      const isDirectory = child.endsWith('/')
      mutations.push({
        kind: 'create',
        relativePath: isDirectory ? child.slice(0, -1) : child,
        isDirectory
      })
    }
  }
  return { files: result, mutations, removedDirs }
}
