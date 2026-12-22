import type { DirEntry } from '../../../../shared/file-listing/directory-entry'
import { getParentRelativeDir } from './file-explorer-loaded-dir-scope'
import type { TreeNode } from './file-explorer/tree/file-explorer-types'
import type { FileExplorerTreeFileMutation } from './file-explorer-tree-watch-mutations'

/** What the explorer learned about symlinked rows; worktree-relative paths without a trailing slash. */
export type FileExplorerFolderLinks = {
  /** Rows a host listing reported as symlinks. */
  symlinks: Set<string>
  /** Links the user opened as folders though the host lists them as files (followSymlinks off). */
  openedLinks: Set<string>
  /** Folders listed through a project folder link that leads out of the project. */
  outsideDirs: Set<string>
}

const linksByWorktree = new Map<string, FileExplorerFolderLinks>()

export function createFileExplorerFolderLinks(): FileExplorerFolderLinks {
  return { symlinks: new Set(), openedLinks: new Set(), outsideDirs: new Set() }
}

/** Per worktree so opened links survive switching away and back; main still verifies every link. */
export function getFileExplorerFolderLinks(
  worktreeId: string,
  worktreePath: string
): FileExplorerFolderLinks {
  const key = `${worktreeId}\0${worktreePath}`
  let links = linksByWorktree.get(key)
  if (!links) {
    links = createFileExplorerFolderLinks()
    linksByWorktree.set(key, links)
  }
  return links
}

/** A listed link row or a folder under an outside listing may follow a project folder link; a folder that only became a link stays refused until clicked. */
export function canFollowFolderLink(links: FileExplorerFolderLinks, relativeDir: string): boolean {
  return links.symlinks.has(relativeDir) || links.outsideDirs.has(getParentRelativeDir(relativeDir))
}

/** Rows under an outside listing are browse-only and open by absolute path. */
export function isOutsideProjectEntry(
  links: FileExplorerFolderLinks,
  relativePath: string
): boolean {
  return links.outsideDirs.has(getParentRelativeDir(relativePath))
}

/** Record one listing; opened links come back as folders so a re-read does not demote them to files. */
export function recordFolderLinkListing(
  links: FileExplorerFolderLinks,
  relativeDir: string,
  entries: DirEntry[],
  outsideProject: boolean
): DirEntry[] {
  if (outsideProject) {
    links.outsideDirs.add(relativeDir)
  } else {
    links.outsideDirs.delete(relativeDir)
  }
  const prefix = relativeDir ? `${relativeDir}/` : ''
  let patched: DirEntry[] | null = null
  entries.forEach((entry, index) => {
    if (!entry.isSymlink) {
      return
    }
    const path = `${prefix}${entry.name}`
    links.symlinks.add(path)
    if (!entry.isDirectory && links.openedLinks.has(path)) {
      patched ??= [...entries]
      patched[index] = { ...entry, isDirectory: true }
    }
  })
  return patched ?? entries
}

/** Show a link the host lists as a file as a folder and list it; undone when it can't be listed. */
export async function openFolderLinkAsDirectory(
  links: FileExplorerFolderLinks,
  relativePath: string,
  tree: {
    applyMutations: (mutations: readonly FileExplorerTreeFileMutation[]) => void
    loadDirs: (relativeDirs: readonly string[]) => Promise<void>
    isDirLoaded: (relativeDir: string) => boolean
  }
): Promise<boolean> {
  links.openedLinks.add(relativePath)
  tree.applyMutations([{ kind: 'create', relativePath, isDirectory: true }])
  await tree.loadDirs([relativePath])
  if (tree.isDirLoaded(relativePath)) {
    return true
  }
  links.openedLinks.delete(relativePath)
  tree.applyMutations([{ kind: 'create', relativePath, isDirectory: false }])
  return false
}

/** Explorer-opened tabs for outside-project rows store absolute paths so they keep user-named access. */
export function fileExplorerNodeTabRelativePath(node: TreeNode): string {
  return node.outsideProject ? node.path : node.relativePath
}
