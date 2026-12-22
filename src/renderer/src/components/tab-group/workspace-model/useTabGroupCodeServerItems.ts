import { useMemo } from 'react'
import type { CodeServerTab } from '../../../../../shared/code-server-types'
import type { Tab } from '../../../../../shared/workspace-layout/tab-groups/tab-types'

type LabelledTabItem = { id: string; label: string }

export function useCodeServerTabItems(
  groupTabs: readonly Tab[],
  codeServerTabs: readonly CodeServerTab[]
): LabelledTabItem[] {
  return useMemo(
    () =>
      groupTabs
        .filter((item) => item.contentType === 'vscode')
        .map((item) => {
          const cs = codeServerTabs.find((candidate) => candidate.id === item.entityId)
          return cs ? { id: cs.id, label: cs.label } : null
        })
        .filter((item): item is LabelledTabItem => item !== null),
    [groupTabs, codeServerTabs]
  )
}
