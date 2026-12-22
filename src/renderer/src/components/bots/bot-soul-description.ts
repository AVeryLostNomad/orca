import { useEffect, useState } from 'react'
import { soulDescription } from '../../../../shared/bot-soul'
import { botTemplateText } from '../../../../shared/bots/bot-template-text'
import { useTranslate } from '@/i18n/use-translate'
import { normalizeRuntimePathForComparison } from '../../../../shared/file-access/cross-platform-path'
import {
  ORCA_EDITOR_DOCUMENT_SAVED_EVENT,
  type EditorDocumentSavedDetail
} from '@/components/editor/autosave/editor-autosave'
import { useBotHostOffline } from '@/lib/bot-host-views'

import {
  type BotHome,
  botHomeKey,
  botHomePath,
  readBotHomeFile,
  subscribeToBotHomeFileSaves
} from '../settings/bots/bot-home-files'
import { useStableBotHome } from '../settings/bots/use-bot-home-file'

/** The SOUL.md text the editor just saved, when the saved document is this home's SOUL.md on its host. */
function editorSavedSoul(home: BotHome, event: Event): string | null {
  const detail =
    event instanceof CustomEvent ? (event.detail as EditorDocumentSavedDetail | null) : null
  // The same path on another host is another file.
  return detail?.owner.executionHostId === home.bot.hostId &&
    normalizeRuntimePathForComparison(detail.filePath) ===
      normalizeRuntimePathForComparison(botHomePath(home, 'SOUL.md'))
    ? detail.content
    : null
}

/** Tickets for overlapping reads and saves: only the newest is current, and none once closed. */
function newestTicket(): {
  take: () => number
  isNewest: (ticket: number) => boolean
  close: () => void
} {
  let latest = 0
  let closed = false
  return {
    take: () => (latest += 1),
    isNewest: (ticket) => !closed && ticket === latest,
    close: () => {
      closed = true
    }
  }
}

/** The bot's description: the first paragraph of its SOUL.md, read on its host. It follows every
 *  save made here (Settings' Soul field or SOUL.md's editor tab), reads again when Orca regains
 *  focus (the bot or another app may have changed it), and when the host comes back. */
export function useBotSoulDescription(listedHome: BotHome | null): string | null {
  const t = useTranslate()
  const [description, setDescription] = useState<string | null>(null)
  const home = useStableBotHome(listedHome)
  // A disconnected host can't be read; coming back reads again, so a read that failed while it was down recovers.
  const offline = useBotHostOffline(listedHome?.bot.hostId ?? 'local')
  useEffect(() => {
    if (!home || offline) {
      return
    }
    // Every read and save takes a ticket, so only the newest one sets the text.
    const tickets = newestTicket()
    const show = (content: string): void => {
      tickets.take()
      setDescription(soulDescription(content))
    }
    const read = (): void => {
      const ticket = tickets.take()
      readBotHomeFile(home, 'SOUL.md').then(
        (content) =>
          tickets.isNewest(ticket) ? setDescription(soulDescription(content)) : undefined,
        () => undefined
      )
    }
    const key = botHomeKey(home)
    const stopSaves = subscribeToBotHomeFileSaves((save) => {
      if (save.relativePath === 'SOUL.md' && botHomeKey(save.home) === key) {
        show(save.content)
      }
    })
    const onEditorSaved = (event: Event): void => {
      const content = editorSavedSoul(home, event)
      if (content !== null) {
        show(content)
      }
    }
    window.addEventListener(ORCA_EDITOR_DOCUMENT_SAVED_EVENT, onEditorSaved)
    window.addEventListener('focus', read)
    read()
    return () => {
      tickets.close()
      stopSaves()
      window.removeEventListener(ORCA_EDITOR_DOCUMENT_SAVED_EVENT, onEditorSaved)
      window.removeEventListener('focus', read)
    }
  }, [home, offline])
  // Why: a template's purpose is saved in English; it reads in the UI language until the owner rewrites it.
  return description === null ? null : botTemplateText(description, t)
}
