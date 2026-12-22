import { app } from 'electron'
import { mainProcessState as state } from './main-process-state'
import { publishOpenWithFiles } from './main-window/open-with-files-delivery'
import { documentPathsFromArguments } from './open-routing/os-opened-documents'

/** Documents (Markdown/CSV/TSV) take the document lane; the editor lane gets everything else. */
export function captureOpenWithArguments(argv: readonly string[]): void {
  state.openWithFiles.captureFromArgv(
    argv.filter((argument) => documentPathsFromArguments([argument]).length === 0),
    publishOpenWithFiles
  )
}

export function captureOpenWithFile(filePath: string): boolean {
  if (!state.openWithFiles.capture([filePath], publishOpenWithFiles)) {
    return false
  }
  app.addRecentDocument(filePath)
  return true
}
