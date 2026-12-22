import { useEffect, useState } from 'react'
import type { editor } from 'monaco-editor'
import type { WorkingDocumentId } from '@/store/slices/editor/working-document'
import { useAppStore } from '@/store'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { monaco } from '@/lib/editor/monaco/monaco-setup'
import { runWithFinally } from '@/lib/run-with-finally'
import { getConnectionIdForFile } from '@/lib/workspace/ownership/connection-context'
import { findWorktreeById } from '@/store/github/refresh/worktree-refresh'
import { selectFolderWorkspaces } from '@/store/workspaces/catalog/workspace-record-fields'
import { parseWorkspaceKey } from '../../../../shared/workspace/identity/workspace-scope'
import { acquireLspSession, onLspSessionStatus, type LspSessionLease } from './lsp-client'
import { ensureLspDocumentBinding } from './lsp-document-binding'
import { ensureLspDiagnosticsSubscription } from './lsp-diagnostics-markers'
import { ensureLspProvidersForLanguage } from './lsp-monaco-providers'
import { ensureLspPullDiagnostics } from './lsp-pull-diagnostics'
import { ensureLspServerMessageToasts } from './lsp-server-message-toasts'
import { attachLspDocCommentAutoInsert } from './lsp-auto-insert'
import {
  disableBuiltInFeaturesForLspServer,
  lspServerFormatsOnType,
  lspServerForLanguageIfEnabled
} from './lsp-language-support'
import { installLspEditorOpener } from './lsp-editor-opener'
import { lspCapability } from './lsp-provider-binding-access'
import { resolveLspProjectServer } from './lsp-project-server-detect'

function resolveLocalWorkspaceRoot(worktreeId: string): string | null {
  const state = useAppStore.getState()
  const scope = parseWorkspaceKey(worktreeId)
  if (scope?.type === 'folder') {
    const workspace = selectFolderWorkspaces(state).find(
      (candidate) => candidate.id === scope.folderWorkspaceId
    )
    return workspace && !workspace.connectionId ? workspace.folderPath : null
  }
  return findWorktreeById(state, worktreeId)?.path ?? null
}

export type EditorLspStatus =
  | { phase: 'idle' }
  | { phase: 'installing'; serverId: string; progress: number }
  | { phase: 'starting'; serverId: string }
  | { phase: 'loading-projects'; serverId: string }
  | { phase: 'error'; serverId: string; message: string }

/** Attach language-server intellisense to a mounted file editor. Local
 *  workspaces only for now; remote files silently keep the basic experience.
 *  Returns transient status for the editor's chip (idle once ready). */
export function useLspForEditor(args: {
  mountedEditor: editor.IStandaloneCodeEditor | null
  filePath: string
  language: string
  documentId?: WorkingDocumentId
  worktreeId: string | undefined
}): EditorLspStatus {
  const { mountedEditor, filePath, language, worktreeId, documentId } = args
  const settings = useAppStoreKey('settings')
  const serverId = lspServerForLanguageIfEnabled(settings, language)
  const [status, setStatus] = useState<EditorLspStatus>({ phase: 'idle' })

  useEffect(() => {
    if (!mountedEditor || !serverId || !worktreeId) {
      setStatus({ phase: 'idle' })
      return
    }
    // Local-only: a non-null connection id means SSH/remote ownership.
    if (getConnectionIdForFile(worktreeId, filePath) !== null) {
      setStatus({ phase: 'idle' })
      return
    }
    const rootPath = resolveLocalWorkspaceRoot(worktreeId)
    if (!rootPath) {
      setStatus({ phase: 'idle' })
      return
    }
    let cancelled = false
    const editorDisposers: (() => void)[] = []
    // May be swapped for a project-conditional server (e.g. Angular for .html)
    // or dropped (C# outside Unity projects).
    let activeServerId = serverId
    let serverResolved = false
    const unsubscribeInstallState = window.api?.lsp?.onServerStateChanged?.(
      ({ serverId: changedServerId, state }) => {
        if (cancelled || !serverResolved || changedServerId !== activeServerId) {
          return
        }
        if (state.phase === 'installing') {
          setStatus({ phase: 'installing', serverId: activeServerId, progress: state.progress })
        }
      }
    )
    let lease: LspSessionLease | null = null
    const attach = async (): Promise<void> => {
      try {
        const projectServerId = await resolveLspProjectServer(
          useAppStore.getState().settings,
          serverId,
          rootPath,
          filePath
        )
        if (cancelled) {
          return
        }
        if (!projectServerId) {
          setStatus({ phase: 'idle' })
          return
        }
        activeServerId = projectServerId
        serverResolved = true
        setStatus({ phase: 'starting', serverId: activeServerId })
        lease = await acquireLspSession(activeServerId, rootPath)
        if (!lease) {
          if (!cancelled) {
            setStatus({
              phase: 'error',
              serverId: activeServerId,
              message: 'Language server unavailable'
            })
          }
          return
        }
        if (cancelled) {
          return
        }
        const model = mountedEditor.getModel()
        if (!model || model.isDisposed()) {
          setStatus({ phase: 'idle' })
          return
        }
        installLspEditorOpener(monaco)
        ensureLspDiagnosticsSubscription(monaco, lease.session)
        ensureLspServerMessageToasts(lease.session)
        ensureLspProvidersForLanguage(monaco, language, lease.session)
        disableBuiltInFeaturesForLspServer(activeServerId)
        const session = lease.session
        const binding = ensureLspDocumentBinding(
          model,
          lease,
          filePath,
          language,
          worktreeId,
          documentId
        )
        lease = null
        ensureLspPullDiagnostics(monaco, binding)
        const autoInsert = attachLspDocCommentAutoInsert(monaco, mountedEditor, binding)
        if (autoInsert) {
          editorDisposers.push(() => autoInsert.dispose())
        }
        if (
          lspServerFormatsOnType(session.serverId) &&
          lspCapability(session, 'documentOnTypeFormattingProvider')
        ) {
          mountedEditor.updateOptions({ formatOnType: true })
          editorDisposers.push(() => {
            // A disposed editor has no model; its options are gone with it.
            if (mountedEditor.getModel()) {
              mountedEditor.updateOptions({ formatOnType: false })
            }
          })
        }
        const showProjectStatus = (): void =>
          setStatus(
            session.projectInitializationPending
              ? { phase: 'loading-projects', serverId: session.serverId }
              : { phase: 'idle' }
          )
        showProjectStatus()
        if (session.projectInitializationPending !== undefined) {
          editorDisposers.push(onLspSessionStatus(session, showProjectStatus))
        }
      } catch (error) {
        if (!cancelled) {
          setStatus({ phase: 'error', serverId: activeServerId, message: String(error) })
        }
      }
    }
    void runWithFinally(attach, () => lease?.release())
    return () => {
      cancelled = true
      unsubscribeInstallState?.()
      for (const dispose of editorDisposers) {
        dispose()
      }
    }
  }, [mountedEditor, filePath, language, worktreeId, documentId, serverId])
  return status
}
