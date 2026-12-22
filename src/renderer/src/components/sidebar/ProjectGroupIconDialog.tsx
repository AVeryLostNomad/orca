import { useEffect, useState } from 'react'
import { RotateCcw } from 'lucide-react'
import type { ProjectGroup } from '../../../../shared/project/groups/project-group-types'
import {
  MAX_REPO_MONOGRAM_CHARACTERS,
  sanitizeRepoMonogramText,
  type RepoIcon
} from '../../../../shared/repository/appearance/repo-icon'
import { suggestRepoMonogram } from '../../../../shared/repository/appearance/repo-monogram'
import { useTranslate } from '@/i18n/use-translate'
import { RepoIconGlyph } from '@/components/repo/repo-icon'
import { RepositoryIconColorSection } from '@/components/settings/repository/identity/RepositoryIconColorSection'
import { RepositoryIconTabs } from '@/components/settings/repository/identity/RepositoryIconTabs'
import { resolveRepoHeaderColor } from '@/components/sidebar/worktree-list/rows/project-header-color'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'

function GroupLettersField({
  groupName,
  value,
  onChange
}: {
  groupName: string
  value: string
  onChange: (text: string) => void
}): React.JSX.Element {
  const t = useTranslate()
  // An emptied field stays empty while typing; the icon keeps its last valid letters.
  const [draft, setDraft] = useState<string | null>(null)
  return (
    <Input
      value={draft ?? value}
      onChange={(event) => {
        const text = sanitizeRepoMonogramText(event.target.value.toLocaleUpperCase())
        setDraft(text ?? '')
        if (text) {
          onChange(text)
        }
      }}
      onBlur={() => setDraft(null)}
      maxLength={MAX_REPO_MONOGRAM_CHARACTERS * 2}
      aria-label={t('auto.components.repo.ProjectPeek.lettersInput', 'Up to 2 letters')}
      placeholder={suggestRepoMonogram(groupName, [])}
    />
  )
}

export function ProjectGroupIconDialog({
  group,
  onOpenChange,
  onSave
}: {
  group: ProjectGroup | null
  onOpenChange: (open: boolean) => void
  onSave: (
    groupId: string,
    appearance: { icon: RepoIcon | null; color: string | null }
  ) => Promise<boolean>
}): React.JSX.Element {
  const t = useTranslate()
  const [draftIcon, setDraftIcon] = useState<RepoIcon | null>(group?.icon ?? null)
  const [draftColor, setDraftColor] = useState<string | null>(group?.color ?? null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    setDraftIcon(group?.icon ?? null)
    setDraftColor(group?.color ?? null)
  }, [group])

  const initialTab =
    draftIcon?.type === 'letters' || draftIcon?.type === 'emoji'
      ? draftIcon.type
      : draftIcon?.type === 'lucide' || draftIcon?.type === 'fontawesome'
        ? 'icon'
        : 'avatar'

  return (
    <Dialog open={group !== null} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {t('auto.components.sidebar.ProjectGroupIconDialog.title', 'Customize Group')}
          </DialogTitle>
          <DialogDescription>
            {t(
              'auto.components.sidebar.ProjectGroupIconDialog.description',
              'Choose the icon and color shown for this group in the sidebar.'
            )}
          </DialogDescription>
        </DialogHeader>
        <div className="flex items-center gap-3 rounded-lg border border-border p-3">
          <RepoIconGlyph
            repoIcon={draftIcon}
            color={resolveRepoHeaderColor(draftColor)}
            className="size-10 shrink-0 rounded-md bg-muted/30"
            iconClassName="size-5"
          />
          <div className="min-w-0 flex-1 truncate text-sm font-medium">{group?.name}</div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setDraftIcon(null)
              setDraftColor(null)
            }}
          >
            <RotateCcw className="size-3.5" />
            {t('auto.components.sidebar.ProjectGroupIconDialog.reset', 'Reset')}
          </Button>
        </div>
        <RepositoryIconColorSection badgeColor={draftColor} onBadgeColorChange={setDraftColor} />
        <RepositoryIconTabs
          key={`${group?.id ?? 'closed'}:${initialTab}`}
          initialTab={initialTab}
          lettersPanel={
            <GroupLettersField
              groupName={group?.name ?? ''}
              value={draftIcon?.type === 'letters' ? draftIcon.text : ''}
              onChange={(text) => setDraftIcon({ type: 'letters', text })}
            />
          }
          selectedLucideName={draftIcon?.type === 'lucide' ? draftIcon.name : null}
          selectedFontAwesome={
            draftIcon?.type === 'fontawesome'
              ? { name: draftIcon.name, style: draftIcon.style }
              : null
          }
          selectedEmoji={draftIcon?.type === 'emoji' ? draftIcon.emoji : ''}
          showGitHubAvatar={false}
          onSetIcon={setDraftIcon}
        />
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            {t('auto.components.sidebar.ProjectGroupIconDialog.cancel', 'Cancel')}
          </Button>
          <Button
            type="button"
            disabled={!group || saving}
            onClick={() => {
              if (!group) {
                return
              }
              setSaving(true)
              void onSave(group.id, { icon: draftIcon, color: draftColor }).then((saved) => {
                setSaving(false)
                if (saved) {
                  onOpenChange(false)
                }
              })
            }}
          >
            {saving
              ? t('auto.components.sidebar.ProjectGroupIconDialog.saving', 'Saving…')
              : t('auto.components.sidebar.ProjectGroupIconDialog.save', 'Save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
