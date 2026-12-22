import { useEffect } from 'react'
import { useAppStore } from '@/store/index'
import { attachClosedEditorTabCleanup } from './closed-editor-tab-controller'

/** Tracks closed editor tabs through the registry's URI factory, so nothing here imports Monaco at boot. */
export function useClosedEditorTabCleanup(): void {
  useEffect(() => attachClosedEditorTabCleanup(useAppStore), [])
}
