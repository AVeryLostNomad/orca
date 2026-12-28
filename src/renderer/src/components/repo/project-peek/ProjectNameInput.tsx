import React from 'react'
import { Input } from '@/components/ui/input'
import { useTranslate } from '@/i18n/use-translate'
import { useLatestHandler } from '@/lib/use-latest-handler'

/** Renames on Enter, blur or close; Escape or an empty name keeps the current one. */
export function ProjectNameInput({
  name,
  onRename
}: {
  name: string
  onRename: (name: string) => Promise<boolean>
}): React.JSX.Element {
  const t = useTranslate()
  const [draft, setDraft] = React.useState<string | null>(null)
  // The last name sent: Enter then blur must not send it twice while the store catches up.
  const sentRef = React.useRef<string | null>(null)

  const commit = (): void => {
    const next = draft?.trim()
    if (!next || next === name) {
      setDraft(null)
      return
    }
    if (next === sentRef.current) {
      return
    }
    sentRef.current = next
    void onRename(next).then((renamed) => {
      if (sentRef.current === next) {
        sentRef.current = null
        // Hand the field back to the store, which now holds the new name or still the old one.
        setDraft((current) => (current?.trim() === next || !renamed ? null : current))
      }
    })
  }
  const commitLatest = useLatestHandler(commit)
  // Closing the popover removes the field without a blur.
  React.useEffect(() => () => commitLatest(), [commitLatest])

  const edited = draft !== null && draft !== name
  return (
    <Input
      density="compact"
      className="font-semibold"
      aria-label={t('auto.components.settings.RepositoryPane.07deadaa00', 'Display name')}
      // The card reads this to let Escape undo the edit before it closes.
      data-edited={edited ? '' : undefined}
      value={draft ?? name}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing) {
          return
        }
        if (event.key === 'Enter') {
          commit()
        } else if (event.key === 'Escape') {
          setDraft(null)
        }
      }}
    />
  )
}
