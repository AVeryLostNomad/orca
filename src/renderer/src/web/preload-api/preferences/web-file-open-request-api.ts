import { noopUnsubscribe } from '../web-storage'

/** The web client has no OS shell or phone handing it files, so no open is ever queued. */
export const WEB_FILE_OPEN_REQUEST_API = {
  onOpenMarkdownFiles: () => noopUnsubscribe,
  consumePendingMarkdownFileOpens: () => Promise.resolve([]),
  onOpenWithFiles: () => noopUnsubscribe,
  consumePendingOpenWithFiles: () => Promise.resolve([]),
  onOpenFileFromMobile: () => noopUnsubscribe,
  onOpenDiffFromMobile: () => noopUnsubscribe
}
