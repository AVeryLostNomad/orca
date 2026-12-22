import { useEffect, useRef } from 'react'
import { ORCA_BROWSER_GUEST_WEB_PREFERENCES_ATTRIBUTE } from '../../../../shared/browser/guest-lifecycle/browser-guest-web-preferences'

const RENDERER_RECOVERY_INTERVAL_MS = 60_000

export type BottomBrowserWebviewHandle = {
  goHome: () => void
  focus: () => void
  blur: () => void
}

/** One drawer page: a hardened guest in the default browser profile, so existing sign-ins carry over. */
export function BottomBrowserWebview({
  url,
  partition,
  visible,
  handleRef
}: {
  url: string
  partition: string
  visible: boolean
  handleRef: (url: string, handle: BottomBrowserWebviewHandle | null) => void
}): React.JSX.Element {
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const container = containerRef.current
    if (!container) {
      return
    }
    // Partition must be set before src and cannot change after attach, so recreate on change.
    const webview = document.createElement('webview')
    webview.setAttribute('partition', partition)
    webview.setAttribute('webpreferences', ORCA_BROWSER_GUEST_WEB_PREFERENCES_ATTRIBUTE)
    webview.setAttribute('src', url)
    webview.className = 'flex h-full w-full border-0'
    const guestId = `bottom-browser:${url}`
    let registeredWebContentsId: number | null = null
    // Why: the guest is its own WebContents; Orca chords such as the drawer toggle only reach main once registered.
    const registerGuest = (): void => {
      let webContentsId: number
      try {
        webContentsId = webview.getWebContentsId()
      } catch {
        return
      }
      if (webContentsId === registeredWebContentsId) {
        return
      }
      registeredWebContentsId = webContentsId
      void window.api.codeServer?.registerGuest({
        codeServerTabId: guestId,
        webContentsId,
        nativeContextMenu: true
      })
    }
    let lastRecoveryAt = 0
    // Why: a guest that died while hidden would greet the next open with a blank page; skip crash loops.
    const recoverRenderer = (): void => {
      const now = Date.now()
      if (now - lastRecoveryAt < RENDERER_RECOVERY_INTERVAL_MS) {
        return
      }
      lastRecoveryAt = now
      try {
        webview.reload()
      } catch {
        webview.setAttribute('src', url)
      }
    }
    webview.addEventListener('did-attach', registerGuest)
    webview.addEventListener('dom-ready', registerGuest)
    webview.addEventListener('render-process-gone', recoverRenderer)
    container.appendChild(webview)
    handleRef(url, {
      goHome: () => {
        try {
          void webview.loadURL(url)
        } catch {
          webview.setAttribute('src', url)
        }
      },
      focus: () => webview.focus(),
      blur: () => webview.blur()
    })
    return () => {
      webview.removeEventListener('did-attach', registerGuest)
      webview.removeEventListener('dom-ready', registerGuest)
      webview.removeEventListener('render-process-gone', recoverRenderer)
      handleRef(url, null)
      webview.remove()
      void window.api.codeServer?.unregisterGuest({ codeServerTabId: guestId })
    }
  }, [handleRef, partition, url])

  return (
    <div
      ref={containerRef}
      aria-hidden={!visible}
      className={`absolute inset-0 flex ${visible ? '' : 'invisible pointer-events-none'}`}
    />
  )
}
