import { Suspense, useState } from 'react'
import { Github, Image, Link2 } from 'lucide-react'
import type {
  FontAwesomeIconStyle,
  RepoIcon
} from '../../../../../../shared/repository/appearance/repo-icon'
import { Button } from '../../../ui/button'
import { Input } from '../../../ui/input'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../../ui/tabs'
import { useFieldError } from '@/components/ui/field-error'
import { useTranslate } from '@/i18n/use-translate'
import { lazyWithRetry } from '@/app-shell/startup/lazy-with-retry'
import { useRepositoryIconImagePicks } from './use-repository-icon-image-picks'
import { RepositoryIconSearchGrid } from './RepositoryIconSearchGrid'

const RepositoryIconEmojiPicker = lazyWithRetry(
  () =>
    import('./RepositoryIconEmojiPicker').then((module) => ({
      default: module.RepositoryIconEmojiPicker
    })),
  { reloadKey: 'repo-icon-emoji-picker' }
)

type RepositoryIconTabsProps = {
  initialTab: 'letters' | 'avatar' | 'icon' | 'emoji'
  /** The monogram editor, shared with the sidebar project card. */
  lettersPanel: React.ReactNode
  selectedLucideName: string | null
  selectedFontAwesome?: { name: string; style: FontAwesomeIconStyle } | null
  selectedEmoji: string
  loadingGitHub?: boolean
  showGitHubAvatar?: boolean
  onSetIcon: (repoIcon: RepoIcon | null) => void
  onUseGitHubAvatar?: () => void
}

export function RepositoryIconTabs({
  initialTab,
  lettersPanel,
  selectedLucideName,
  selectedFontAwesome = null,
  selectedEmoji,
  loadingGitHub = false,
  showGitHubAvatar = true,
  onSetIcon,
  onUseGitHubAvatar
}: RepositoryIconTabsProps): React.JSX.Element {
  const t = useTranslate()
  const [website, setWebsite] = useState('')
  const [invalidWebsite, setInvalidWebsite] = useState(false)
  const websiteField = useFieldError(
    invalidWebsite &&
      t('auto.components.settings.RepositoryIconPicker.acf31559a0', 'Enter a valid website URL.')
  )

  const { uploadImage: handleUploadImage, applyWebsiteFavicon } =
    useRepositoryIconImagePicks(onSetIcon)
  const handleUseWebsiteFavicon = (): void => {
    setInvalidWebsite(!applyWebsiteFavicon(website))
  }

  return (
    <Tabs defaultValue={initialTab} className="gap-3">
      <TabsList variant="line" className="h-8">
        <TabsTrigger value="letters" className="h-7">
          {t('auto.components.repo.ProjectPeek.styleLetters', 'Letters')}
        </TabsTrigger>
        <TabsTrigger value="avatar" className="h-7 text-xs">
          {t('auto.components.settings.RepositoryIconPicker.2d8bd302fa', 'Avatar')}
        </TabsTrigger>
        <TabsTrigger value="icon" className="h-7 text-xs">
          {t('auto.components.settings.RepositoryIconPicker.b2d7fd2116', 'Icon')}
        </TabsTrigger>
        <TabsTrigger value="emoji" className="h-7 text-xs">
          {t('auto.components.settings.RepositoryIconPicker.c490787d24', 'Emoji')}
        </TabsTrigger>
      </TabsList>

      <TabsContent value="letters">{lettersPanel}</TabsContent>

      <TabsContent value="avatar" className="space-y-3">
        {showGitHubAvatar ? (
          <>
            <Button
              type="button"
              variant="default"
              className="w-full gap-2"
              disabled={loadingGitHub}
              onClick={() => onUseGitHubAvatar?.()}
            >
              <Github className="size-3.5" />
              {t('auto.components.settings.RepositoryIconPicker.cc76342291', 'Use GitHub avatar')}
            </Button>
            <p className="text-xs text-muted-foreground">
              {t(
                'auto.components.settings.RepositoryIconPicker.7da623abcc',
                "Used by default — GitHub always provides one, even when the owner hasn't set a custom image."
              )}
            </p>
          </>
        ) : null}
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="gap-2"
          onClick={() => void handleUploadImage()}
        >
          <Image className="size-3.5" />
          {t('auto.components.settings.RepositoryIconPicker.381b4844fd', 'Upload PNG')}
        </Button>
        <div className="flex gap-2">
          <Input
            {...websiteField.props}
            value={website}
            onChange={(event) => {
              setInvalidWebsite(false)
              setWebsite(event.target.value)
            }}
            placeholder={t(
              'auto.components.settings.RepositoryIconPicker.03ca1a4e9b',
              'example.com'
            )}
            className="h-9 text-sm"
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-9 gap-2"
            onClick={handleUseWebsiteFavicon}
          >
            <Link2 className="size-3.5" />
            {t('auto.components.settings.RepositoryIconPicker.cc1286e263', 'Favicon')}
          </Button>
        </div>
        {websiteField.hint}
        <p className="text-xs text-muted-foreground">
          {t(
            'auto.components.settings.RepositoryIconPicker.fde066a63b',
            'PNG uploads must be 256KB or smaller.'
          )}
        </p>
      </TabsContent>

      <TabsContent value="icon">
        <RepositoryIconSearchGrid
          selectedLucideName={selectedLucideName}
          selectedFontAwesome={selectedFontAwesome}
          onSetIcon={onSetIcon}
        />
      </TabsContent>

      <TabsContent value="emoji">
        <Suspense fallback={null}>
          <RepositoryIconEmojiPicker selectedEmoji={selectedEmoji} onSetIcon={onSetIcon} />
        </Suspense>
      </TabsContent>
    </Tabs>
  )
}
