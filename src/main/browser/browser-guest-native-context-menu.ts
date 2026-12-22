import { BrowserWindow, Menu, clipboard, shell } from 'electron'
import { normalizeExternalBrowserUrl } from '../../shared/browser/navigation/browser-url'
import { translateMain } from '../i18n/main-i18n'
import { readContextMenuSpelling } from '../window/editing/editable-context-menu'

type MenuItem = Electron.MenuItemConstructorOptions

const SEPARATOR: MenuItem = { type: 'separator' }

type NativeContextMenuGuest = Pick<
  Electron.WebContents,
  | 'copy'
  | 'copyImageAt'
  | 'cut'
  | 'navigationHistory'
  | 'paste'
  | 'pasteAndMatchStyle'
  | 'redo'
  | 'reload'
  | 'replaceMisspelling'
  | 'selectAll'
  | 'session'
  | 'undo'
>

function openExternalItems(text: string, rawUrl: string): MenuItem[] {
  const url = normalizeExternalBrowserUrl(rawUrl)
  return url ? [{ label: text, click: () => void shell.openExternal(url) }] : []
}

function editableSections(
  params: Electron.ContextMenuParams,
  guest: NativeContextMenuGuest
): MenuItem[][] {
  const { suggestions, misspelledWord } = readContextMenuSpelling(params)
  const spelling: MenuItem[] = suggestions.map((suggestion) => ({
    label: suggestion,
    click: () => guest.replaceMisspelling(suggestion)
  }))
  if (misspelledWord) {
    spelling.push({
      label: translateMain('browserGuestContextMenu.addToDictionary', 'Add to dictionary'),
      click: () => guest.session.addWordToSpellCheckerDictionary(misspelledWord)
    })
  }
  const flags = params.editFlags
  return [
    spelling,
    [
      {
        label: translateMain('browserGuestContextMenu.undo', 'Undo'),
        enabled: flags.canUndo,
        click: () => guest.undo()
      },
      {
        label: translateMain('browserGuestContextMenu.redo', 'Redo'),
        enabled: flags.canRedo,
        click: () => guest.redo()
      }
    ],
    [
      {
        label: translateMain('browserGuestContextMenu.cut', 'Cut'),
        enabled: flags.canCut,
        click: () => guest.cut()
      },
      {
        label: translateMain('browserGuestContextMenu.copy', 'Copy'),
        enabled: flags.canCopy,
        click: () => guest.copy()
      },
      {
        label: translateMain('browserGuestContextMenu.paste', 'Paste'),
        enabled: flags.canPaste,
        click: () => guest.paste()
      },
      {
        label: translateMain('browserGuestContextMenu.pasteAsPlainText', 'Paste as plain text'),
        enabled: flags.canPaste,
        click: () => guest.pasteAndMatchStyle()
      },
      {
        label: translateMain('browserGuestContextMenu.selectAll', 'Select all'),
        enabled: flags.canSelectAll,
        click: () => guest.selectAll()
      }
    ]
  ]
}

/** Chrome's usual items, for guest pages that have no Orca browser chrome of their own. */
export function buildGuestNativeContextMenuTemplate(
  params: Electron.ContextMenuParams,
  guest: NativeContextMenuGuest
): MenuItem[] {
  const sections: MenuItem[][] = []
  if (params.isEditable) {
    sections.push(...editableSections(params, guest))
  } else if (params.selectionText.trim()) {
    sections.push([
      { label: translateMain('browserGuestContextMenu.copy', 'Copy'), click: () => guest.copy() }
    ])
  }
  if (params.linkURL) {
    sections.push([
      ...openExternalItems(
        translateMain('browserGuestContextMenu.openLink', 'Open link in browser'),
        params.linkURL
      ),
      {
        label: translateMain('browserGuestContextMenu.copyLinkAddress', 'Copy link address'),
        click: () => clipboard.writeText(params.linkURL)
      }
    ])
  }
  if (params.mediaType === 'image' && params.srcURL) {
    sections.push([
      {
        label: translateMain('browserGuestContextMenu.copyImage', 'Copy image'),
        enabled: params.hasImageContents,
        click: () => guest.copyImageAt(params.x, params.y)
      },
      {
        label: translateMain('browserGuestContextMenu.copyImageAddress', 'Copy image address'),
        click: () => clipboard.writeText(params.srcURL)
      },
      ...openExternalItems(
        translateMain('browserGuestContextMenu.openImage', 'Open image in browser'),
        params.srcURL
      )
    ])
  }
  if (sections.length === 0) {
    const history = guest.navigationHistory
    sections.push([
      {
        label: translateMain('browserGuestContextMenu.back', 'Back'),
        enabled: history.canGoBack(),
        click: () => history.goBack()
      },
      {
        label: translateMain('browserGuestContextMenu.forward', 'Forward'),
        enabled: history.canGoForward(),
        click: () => history.goForward()
      },
      {
        label: translateMain('browserGuestContextMenu.reload', 'Reload'),
        click: () => guest.reload()
      }
    ])
  }
  return sections
    .filter((section) => section.length > 0)
    .flatMap((section, index) => (index === 0 ? section : [SEPARATOR, ...section]))
}

export function setupGuestNativeContextMenu(guest: Electron.WebContents): () => void {
  const onContextMenu = (_event: Electron.Event, params: Electron.ContextMenuParams): void => {
    const host = guest.hostWebContents
    const window = host && !host.isDestroyed() ? BrowserWindow.fromWebContents(host) : null
    if (!window || window.isDestroyed() || guest.isDestroyed()) {
      return
    }
    // No coordinates: the menu opens at the cursor, sidestepping guest-to-window offsets.
    Menu.buildFromTemplate(buildGuestNativeContextMenuTemplate(params, guest)).popup({ window })
  }
  guest.on('context-menu', onContextMenu)
  return () => {
    try {
      guest.off('context-menu', onContextMenu)
    } catch {
      // Why: best-effort — guest may already be destroyed during teardown.
    }
  }
}
