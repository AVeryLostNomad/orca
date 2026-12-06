import { useEffect, useState } from 'react'
import { useAppStore } from '@/store'
import { useActiveRepo } from '@/store/selectors'
import { checkRuntimeHooks } from '@/runtime/runtime-hooks-client'
import {
  mergeBottomBrowserTabs,
  normalizeBottomBrowserTabUrl,
  type BottomBrowserTab
} from '../../../../shared/bottom-browser-tabs'
import { getRepoExecutionHostId } from '../../../../shared/execution-host'
import { isFolderRepo } from '../../../../shared/repo-kind'
import { setBottomBrowserTabs } from './bottom-browser-store'

const NO_TABS: BottomBrowserTab[] = []
const TICK_MS = 1_000
const POLL_EVERY_TICKS = 5

function sameTabs(a: BottomBrowserTab[], b: BottomBrowserTab[]): boolean {
  return (
    a.length === b.length &&
    a.every((tab, index) => tab.url === b[index]?.url && tab.title === b[index]?.title)
  )
}

/** Keeps the store's tab list in step with Settings and the active project's orca.yaml. */
export function useBottomBrowserTabsSync(): void {
  const settingsTabs = useAppStore((s) => s.settings?.bottomBrowserTabs ?? NO_TABS)
  const repo = useActiveRepo()
  const repoId = repo && !isFolderRepo(repo) ? repo.id : null
  const hostId = repo ? getRepoExecutionHostId(repo) : null
  // Why per repo: switching projects keeps the other project's pages alive and its buttons instant on return.
  const [yamlTabsByRepoId, setYamlTabsByRepoId] = useState<
    Readonly<Record<string, BottomBrowserTab[]>>
  >({})

  useEffect(() => {
    if (!repoId || !hostId) {
      return
    }
    let cancelled = false
    let loaded = false
    let ticks = 0
    const load = (): void => {
      checkRuntimeHooks(hostId, repoId)
        .then((result) => {
          // Why: at startup main may not resolve the repo yet; an error result keeps the fast retry going.
          if (cancelled || result.status !== 'ok') {
            return
          }
          loaded = true
          const tabs = result.hooks?.bottomBrowserTabs ?? NO_TABS
          setYamlTabsByRepoId((prev) => {
            const known = prev[repoId]
            return known && sameTabs(known, tabs) ? prev : { ...prev, [repoId]: tabs }
          })
        })
        .catch(() => undefined)
    }
    load()
    // Why: orca.yaml edits have no change event; retry each second until read, then re-read every few.
    const poll = setInterval(() => {
      ticks += 1
      if (document.visibilityState === 'visible' && (!loaded || ticks % POLL_EVERY_TICKS === 0)) {
        load()
      }
    }, TICK_MS)
    window.addEventListener('focus', load)
    return () => {
      cancelled = true
      clearInterval(poll)
      window.removeEventListener('focus', load)
    }
  }, [hostId, repoId])

  const projectTabs = (repoId ? yamlTabsByRepoId[repoId] : undefined) ?? NO_TABS
  useEffect(() => {
    const retainedUrls = new Set<string>()
    for (const tab of [...settingsTabs, ...Object.values(yamlTabsByRepoId).flat()]) {
      const url = normalizeBottomBrowserTabUrl(tab.url)
      if (url) {
        retainedUrls.add(url)
      }
    }
    setBottomBrowserTabs(mergeBottomBrowserTabs(settingsTabs, projectTabs), retainedUrls)
  }, [projectTabs, settingsTabs, yamlTabsByRepoId])
}
