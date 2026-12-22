import { useAppStore } from '@/store/index'
import type { RuntimeFileReadArgs } from '@/runtime/files/runtime-file-client-types'
import type { FileContent } from './editor-panel-content-types'

/** Moves the tab onto the grant that served this read, and routes a binary file's byte reads through it. */
export function adoptServedFileGrant(
  id: string,
  readArgs: RuntimeFileReadArgs,
  result: FileContent
): FileContent {
  const servedGrantId = result.terminalArtifactGrantId
  const state = useAppStore.getState()
  const tabGrantId = state.openFiles.find((file) => file.id === id)?.terminalArtifactGrantId
  // Why: the read renews a lapsed grant; keep the tab on it, as a save that renews one does. A
  // read-only copy stays off the tab, as a read-only grant does, so the next read still says so.
  if (
    servedGrantId &&
    !result.readOnly &&
    tabGrantId === readArgs.terminalArtifactGrantId &&
    tabGrantId &&
    servedGrantId !== tabGrantId
  ) {
    state.setTerminalArtifactGrant(id, servedGrantId)
  }
  // Why: a bytes custom editor pages a binary file on the same route, a granted one through the grant that served it.
  const byteSource = result.isBinary
    ? servedGrantId
      ? { ...readArgs, terminalArtifactGrantId: servedGrantId }
      : readArgs
    : null
  return byteSource ? { ...result, byteSource } : result
}
