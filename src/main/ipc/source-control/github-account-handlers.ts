import type { IpcHandleRegistrar } from '../lazy-ipc-handle-group'
import { appStarSourceSchema } from '../../../shared/github/repositories/gh-star-source'
import { resolveGhAccountRequiredHost } from '../../github/accounts/account-binding-required-host'
import { diagnoseGhAuth } from '../../github/accounts/auth-diagnose'
import { checkOrcaStarred, starOrca } from '../../github/client/fetch/orca-star'
import { getAuthenticatedViewer } from '../../github/client/fetch/authenticated-viewer'
import {
  listGhAccountBindingInventory,
  validateGhAccountBinding
} from '../../github/accounts/gh-account-binding-inventory'
import { deleteGithubPatToken, saveGithubPatToken } from '../../github/github-pat-store'
import { invalidateGithubAccountToken } from '../../github/github-account-env'
import { resolveGithubAuthorIdentity } from '../../github/github-author-identity'
import { getRateLimit } from '../../github/api/rate-limit'
import type { Store } from '../../persistence/loading-store/store'
import { getCohortAtEmit } from '../../telemetry/cohort-classifier'
import { track } from '../../telemetry/client'
import { assertRegisteredGitHubRepo, getGitHubLocalGitOptionArgs } from './github-repo-routing'
import { randomUUID } from 'node:crypto'
import type { GithubPatAccountMeta } from '../../../shared/github/github-account-ref'

export function registerGitHubAccountHandlers(store: Store, ipc: IpcHandleRegistrar): void {
  ipc.handle('gh:viewer', () => getAuthenticatedViewer())
  ipc.handle('gh:checkOrcaStarred', () => checkOrcaStarred())
  ipc.handle('gh:starOrca', async (_event, source: unknown) => {
    const sourceParse = appStarSourceSchema.safeParse(source)
    const starred = await starOrca()
    if (starred && sourceParse.success) {
      track('app_starred_orca', {
        source: sourceParse.data,
        ...getCohortAtEmit()
      })
    }
    return starred
  })

  ipc.handle('gh:rateLimit', (_event, args?: { force?: boolean }) =>
    getRateLimit(args?.force ? { force: true } : undefined)
  )

  ipc.handle('gh:diagnoseAuth', (_event, args?: { host?: string }) => diagnoseGhAuth(args?.host))

  ipc.handle('gh:resolveAuthorIdentity', (_event, args?: { accountRef?: string }) =>
    resolveGithubAuthorIdentity(args?.accountRef)
  )

  ipc.handle(
    'gh:addPatAccount',
    async (_event, args: { label: string; host?: string; token: string }) => {
      const label = String(args.label ?? '').trim()
      const token = String(args.token ?? '').trim()
      const host = String(args.host ?? '').trim() || 'github.com'
      if (!label || !token) {
        throw new Error('A label and token are required')
      }
      const meta: GithubPatAccountMeta = { id: randomUUID(), label, host }
      await saveGithubPatToken(meta.id, token)
      const existing = store.getSettings().githubPatAccounts ?? []
      store.updateSettings({ githubPatAccounts: [...existing, meta] }, { notifyListeners: true })
      return meta
    }
  )

  ipc.handle('gh:removePatAccount', async (_event, args: { id: string }) => {
    const existing = store.getSettings().githubPatAccounts ?? []
    store.updateSettings(
      { githubPatAccounts: existing.filter((meta) => meta.id !== args.id) },
      { notifyListeners: true }
    )
    await deleteGithubPatToken(args.id)
    invalidateGithubAccountToken(`pat:${args.id}`)
    return true
  })

  ipc.handle(
    'gh:listBindableAccounts',
    async (_event, args: { repoPath: string; repoId?: string; refreshCapability?: boolean }) => {
      const repo = assertRegisteredGitHubRepo(args, store)
      const localGitOptions = getGitHubLocalGitOptionArgs(store, repo)[0] ?? {}
      const requiredHost = await resolveGhAccountRequiredHost(repo, localGitOptions)
      return listGhAccountBindingInventory(localGitOptions, {
        refreshCapability: args.refreshCapability === true,
        ...(requiredHost ? { requiredHost } : {})
      })
    }
  )

  ipc.handle(
    'gh:validateAccountBinding',
    async (_event, args: { repoPath: string; repoId?: string; host: string; user: string }) => {
      const repo = assertRegisteredGitHubRepo(args, store)
      const localGitOptions = getGitHubLocalGitOptionArgs(store, repo)[0] ?? {}
      const requiredHost = await resolveGhAccountRequiredHost(repo, localGitOptions)
      return validateGhAccountBinding(
        { host: args.host, user: args.user },
        localGitOptions,
        requiredHost ? { requiredHost } : {}
      )
    }
  )
}
