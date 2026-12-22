import { app, dialog } from 'electron'
import { mainProcessState as state } from '../main-process-state'
import { mainWindow } from '../../window/app-window-registry'

/** False until the renderer listens; the caller keeps the paths queued for its pull. */
export function publishOpenWithFiles(paths: string[]): boolean {
  const contents = mainWindow()?.webContents
  // The renderer attaches this listener with the document one, once its session is restored.
  if (
    !state.osDocumentOpenListenerReady ||
    !contents ||
    contents.isDestroyed() ||
    contents.isLoading()
  ) {
    return false
  }
  contents.send('ui:openWithFiles', { paths })
  return true
}

export async function openFilesFromPicker(): Promise<void> {
  const { canceled, filePaths } = await dialog.showOpenDialog({
    properties: ['openFile', 'multiSelections']
  })
  if (canceled || filePaths.length === 0) {
    return
  }
  if (state.openWithFiles.capture(filePaths, publishOpenWithFiles)) {
    for (const filePath of filePaths) {
      app.addRecentDocument(filePath)
    }
    state.desktopActivationGate?.requestActivation()
  }
}
