import { beforeEach, describe, expect, it, vi } from 'vitest'

const { send, state } = vi.hoisted(() => ({
  send: vi.fn(),
  state: { osDocumentOpenListenerReady: false }
}))

vi.mock('electron', () => ({ app: {}, dialog: {} }))
vi.mock('../main-process-state', () => ({ mainProcessState: state }))
vi.mock('../../window/app-window-registry', () => ({
  mainWindow: () => ({ webContents: { isDestroyed: () => false, isLoading: () => false, send } })
}))

const { publishOpenWithFiles } = await import('./open-with-files-delivery')
const { OpenWithFileState } = await import('../open-with-file-state')

describe('publishOpenWithFiles', () => {
  beforeEach(() => {
    send.mockClear()
    state.osDocumentOpenListenerReady = false
  })

  it('keeps files opened while the session is still restoring for the renderer to pull', () => {
    const openWithFiles = new OpenWithFileState()

    openWithFiles.capture(['/tmp/a.ts'], publishOpenWithFiles)

    expect(send).not.toHaveBeenCalled()
    expect(openWithFiles.consume()).toEqual(['/tmp/a.ts'])
  })

  it('sends files to a renderer that is listening', () => {
    state.osDocumentOpenListenerReady = true
    const openWithFiles = new OpenWithFileState()

    openWithFiles.capture(['/tmp/a.ts'], publishOpenWithFiles)

    expect(send).toHaveBeenCalledWith('ui:openWithFiles', { paths: ['/tmp/a.ts'] })
    expect(openWithFiles.consume()).toEqual([])
  })
})
