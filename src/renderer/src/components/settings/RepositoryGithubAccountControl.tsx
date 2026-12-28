import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import type { Repo } from '../../../../shared/repository/repo-types'
import type { GhAuthAccount } from '../../../../shared/github/accounts/auth-types'
import {
  formatGithubAccountRef,
  parseGithubAccountRef
} from '../../../../shared/github/github-account-ref'
import { Button } from '../ui/button'
import { Input } from '../ui/input'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '../ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue
} from '../ui/select'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { useTranslate } from '@/i18n/use-translate'
import { getRepoExecutionHostId } from '../../../../shared/execution-host/execution-host'
import { resolveGroupAccountPin } from '../../../../shared/project-account-pins'
import { describeAccountPinFallback } from '../project-accounts/ProjectAccountPinSelect'

const DEFAULT_VALUE = 'default'
const ADD_PAT_VALUE = 'add-pat'

export type RepositoryGithubAccountUpdate = { githubAccountRef: string | null; ghAccount: null }

/** Picks the GitHub account a project authenticates and commits as, including adding a token. */
export function RepositoryGithubAccountControl({
  repo,
  updateRepo,
  compact = false
}: {
  repo: Repo
  updateRepo: (repoId: string, updates: RepositoryGithubAccountUpdate) => void
  /** Popover density. */
  compact?: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const settings = useAppStoreKey('settings')
  const patAccounts = settings?.githubPatAccounts ?? []
  // Null until gh answers, so a pinned account is not called unavailable while still loading.
  const [loadedGhAccounts, setLoadedGhAccounts] = useState<GhAuthAccount[] | null>(null)
  const ghAccounts = loadedGhAccounts ?? []
  const [patDialogOpen, setPatDialogOpen] = useState(false)
  const [patLabel, setPatLabel] = useState('')
  const [patHost, setPatHost] = useState('github.com')
  const [patToken, setPatToken] = useState('')
  const [savingPat, setSavingPat] = useState(false)

  useEffect(() => {
    let cancelled = false
    window.api.gh
      .diagnoseAuth()
      .then((diag) => {
        if (!cancelled) {
          // Env-sourced entries aren't selectable identities — only keyring
          // accounts can be materialized later via `gh auth token --user`.
          setLoadedGhAccounts(diag.accounts.filter((account) => account.source === 'keyring'))
        }
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])

  const projectGroups = useAppStoreKey('projectGroups')
  const inheritedPin = resolveGroupAccountPin(
    projectGroups,
    repo.projectGroupId,
    getRepoExecutionHostId(repo),
    'githubAccountRef'
  )
  const inheritedOptions = [
    ...ghAccounts.map((account) => ({
      value: formatGithubAccountRef({
        kind: 'gh-cli',
        host: account.host,
        user: account.user
      }),
      label: `${account.user} (${account.host})`
    })),
    ...patAccounts.map((meta) => ({
      value: `pat:${meta.id}`,
      label: `${meta.label} (${meta.host})`
    }))
  ]

  // A gh login bound before account pins still applies, so show it where it can be changed or cleared.
  const unpinnedBinding = inheritedPin.value ? undefined : repo.ghAccount
  const currentRef =
    repo.githubAccountRef ??
    (unpinnedBinding ? formatGithubAccountRef({ kind: 'gh-cli', ...unpinnedBinding }) : null)
  const setPin = (githubAccountRef: string | null): void =>
    updateRepo(repo.id, { githubAccountRef, ghAccount: null })
  const parsedCurrent = parseGithubAccountRef(currentRef)
  // Keep a stale pin visible (e.g. gh account logged out) so the user can see and clear it.
  const currentIsListed =
    !parsedCurrent ||
    (parsedCurrent.kind === 'gh-cli'
      ? ghAccounts.some(
          (account) => account.host === parsedCurrent.host && account.user === parsedCurrent.user
        )
      : patAccounts.some((meta) => meta.id === parsedCurrent.id))

  const onSelect = (value: string): void => {
    if (value === ADD_PAT_VALUE) {
      setPatDialogOpen(true)
      return
    }
    setPin(value === DEFAULT_VALUE ? null : value)
  }

  const savePat = async (): Promise<void> => {
    if (savingPat) {
      return
    }
    setSavingPat(true)
    try {
      const meta = await window.api.gh.addPatAccount({
        label: patLabel.trim(),
        host: patHost.trim() || undefined,
        token: patToken.trim()
      })
      setPin(`pat:${meta.id}`)
      setPatDialogOpen(false)
      setPatLabel('')
      setPatToken('')
    } catch (error) {
      toast.error(
        t(
          'auto.components.settings.RepositoryGithubAccountSection.patSaveFailed',
          'Could not save token'
        ),
        { description: error instanceof Error ? error.message : String(error) }
      )
    }
    setSavingPat(false)
  }

  return (
    <>
      <Select value={currentRef ?? DEFAULT_VALUE} onValueChange={onSelect}>
        <SelectTrigger
          size={compact ? 'xs' : 'default'}
          className={compact ? 'w-full' : 'w-full max-w-md'}
          aria-label={t(
            'auto.components.settings.RepositoryGithubAccountSection.title',
            'GitHub Account'
          )}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={DEFAULT_VALUE}>
            {describeAccountPinFallback(
              inheritedPin,
              inheritedOptions,
              t(
                'auto.components.settings.RepositoryGithubAccountSection.defaultOption',
                'Default (active gh account)'
              )
            )}
          </SelectItem>
          {ghAccounts.map((account) => {
            const ref = formatGithubAccountRef({
              kind: 'gh-cli',
              host: account.host,
              user: account.user
            })
            return (
              <SelectItem key={ref} value={ref}>
                {account.user} ({account.host})
              </SelectItem>
            )
          })}
          {patAccounts.map((meta) => (
            <SelectItem key={meta.id} value={`pat:${meta.id}`}>
              {meta.label} ({meta.host})
            </SelectItem>
          ))}
          {currentRef && !currentIsListed ? (
            <SelectItem value={currentRef}>
              {parsedCurrent?.kind === 'gh-cli' && loadedGhAccounts === null
                ? `${parsedCurrent.user} (${parsedCurrent.host})`
                : t(
                    'auto.components.settings.RepositoryGithubAccountSection.unavailableOption',
                    '{{ref}} (unavailable)',
                    { ref: currentRef }
                  )}
            </SelectItem>
          ) : null}
          <SelectSeparator />
          <SelectItem value={ADD_PAT_VALUE}>
            {t(
              'auto.components.settings.RepositoryGithubAccountSection.addPatOption',
              'Add personal access token…'
            )}
          </SelectItem>
        </SelectContent>
      </Select>
      {parsedCurrent?.kind === 'pat' && !compact ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => {
            void window.api.gh.removePatAccount({ id: parsedCurrent.id })
            setPin(null)
          }}
        >
          {t(
            'auto.components.settings.RepositoryGithubAccountSection.removePat',
            'Remove stored token'
          )}
        </Button>
      ) : null}
      <Dialog open={patDialogOpen} onOpenChange={setPatDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {t(
                'auto.components.settings.RepositoryGithubAccountSection.patDialogTitle',
                'Add Personal Access Token'
              )}
            </DialogTitle>
            <DialogDescription>
              {t(
                'auto.components.settings.RepositoryGithubAccountSection.patDialogDescription',
                'The token is stored encrypted on this machine and never synced.'
              )}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <Input
              value={patLabel}
              onChange={(e) => setPatLabel(e.target.value)}
              placeholder={t(
                'auto.components.settings.RepositoryGithubAccountSection.patLabelPlaceholder',
                'Label (e.g. Work account)'
              )}
            />
            <Input
              value={patHost}
              onChange={(e) => setPatHost(e.target.value)}
              placeholder={t(
                'auto.components.settings.RepositoryGithubAccountSection.patHostPlaceholder',
                'github.com'
              )}
            />
            <Input
              type="password"
              value={patToken}
              onChange={(e) => setPatToken(e.target.value)}
              placeholder={t(
                'auto.components.settings.RepositoryGithubAccountSection.patTokenPlaceholder',
                'ghp_…'
              )}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setPatDialogOpen(false)}>
              {t('auto.components.settings.RepositoryGithubAccountSection.cancel', 'Cancel')}
            </Button>
            <Button
              type="button"
              disabled={savingPat || !patLabel.trim() || !patToken.trim()}
              onClick={() => void savePat()}
            >
              {t('auto.components.settings.RepositoryGithubAccountSection.save', 'Save')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
