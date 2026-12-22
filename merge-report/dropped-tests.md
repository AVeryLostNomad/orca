# Tests you had changed that upstream deleted

Upstream cut its suite from 15,727 to 8,048 test files. 396 of the deleted files had edits of yours. Most edits only kept a test compiling. 113 files also had test cases you wrote (206 cases), listed here. The merge drops them. To get one back: `git show stable:<path>`.

**`src/renderer/src/components/editor/editor-save-shared-model.test.ts`**

- both views resolve to one document
- Keep keeps the one shared edit on every view and moves the document baseline
- Reload discards the shared edits and settles the conflict for both views
- Overwrite settles the conflict on both views
- the quit save writes the shared edits once, cleaning every view
- a rich view typing during a source view save leaves the document dirty, then saves
- Reload offers Undo of the discarded shared edits
- Keep clears the conflict for every view before the disk read settles

**`src/main/git/status-diff.test.ts`**

- falls back to HEAD for a proven index-path absence
- keeps a present empty index blob instead of falling back to HEAD
- keeps an unrecognized Git exit 128 unavailable rather than treating it as a deletion
- keeps an unverified invalid HEAD unavailable
- marks a proven absent staged index side without treating it as unavailable

**`src/renderer/src/components/right-sidebar/SourceControl.preview-open.test.tsx`**

- opens a preview diff on the first click and the current working file on double-click
- reuses the modifier-click split for the working-file double-click
- does not treat a nested stage control double-click as a working-file open
- opens Markdown rows as preview diffs while preserving conflict-file routing
- opens a preview branch diff on the first click and the current working file on double-click

**`src/renderer/src/lib/workspace-session-editor-drafts.test.ts`**

- persists canonical dirty content without saving clean document content
- persists the validated host and SSH target from the document target
- persists the disk baseline only with a dirty canonical document
- keeps read-only edit tabs read-only without recovering a draft
- recovers each dirty combined-only document once, including an empty draft

**`src/shared/project-groups.test.ts`**

- normalizes persisted group icons
- keeps matching group ids isolated by execution host
- breaks persisted parent cycles into visible roots
- preserves persisted groups that share an id on different hosts
- clears membership when only a different host owns the group id

**`src/main/ipc/local-file-access-resolution.test.ts`**

- list a project folder link that leads out, and folders under it
- refuse folders not reached through a project link
- refuse links in Orca floating folder, which is not a project
- grant listing only, never file reads

**`src/renderer/src/components/editor/csv/csv-pending-save.test.ts`**

- a save flushes a pending producer and writes its updated text
- a failed pending edit prevents the write and keeps the existing dirty text
- keeps newer text dirty when it lands while an earlier save writes
- autosave leaves an active CSV input alone, and an explicit save commits it

**`src/renderer/src/components/editor/editor-save-disk-precondition.races.test.ts`**

- a sibling view shows the written text after a save, and its next edit saves
- coalesces saves from two views of one document into one write, ending on the saved text
- makes Cmd+S in one view wait for Keep My Edits in its sibling
- after Keep, every view keeps the kept edits, and the save writes them

**`src/renderer/src/components/editor/useEditorPanelContentState.test.tsx`**

- reads a client-local external tab on the client
- reloads a clean working document that the unstaged diff read shows is behind disk
- refreshes a registered editor HEAD baseline without replacing dirty content
- reports a diff read error without manufacturing file content and retries

**`src/renderer/src/components/sidebar/SidebarHeader.test.tsx`**

- reaches Add project in one click
- offers New Prototype after New Worktree for local projects
- hides New Prototype when a remote runtime owns projects
- opens the composer directly while the parallel-work tour points at the button

**`src/renderer/src/lib/http-link-routing.test.ts`**

- keeps the client browser when a default remote loopback route cannot open
- reports a failed remote loopback open the user explicitly sent to Orca
- keeps an explicit remote loopback system-browser action on the viewing client
- keeps non-loopback runtime-owned document links in the system browser

**`src/renderer/src/lib/user-opened-local-path.test.ts`**

- lists a project folder link that leads outside as one
- never follows a link unless the caller allows it
- keeps other failures and paths outside the project as they are
- shows why a link target cannot be listed

**`src/main/daemon/pty-subprocess/native-pty-spawn-windows.test.ts`**

- answers the startup DA1 itself so the shell does not wait out ConPTY's timeout
- strips a startup DA1 query split across output chunks
- leaves a cursor-position announcement for the normal responders

**`src/main/worker-thread-child-process/worker-thread-child-process.test.ts`**

- declines instead of failing a trySpawn when no worker can be started, so callers spawn inline
- runs a barrier process on the worker and returns exact bytes plus termination evidence
- terminates the worker-owned process when the caller aborts

**`src/renderer/src/components/editor/editor-autosave.test.ts`**

- only autosaves ready writable canonical documents
- rejects an unclaimed document save rather than reporting a dropped save
- lets a document quiesce proceed when no editor controller is mounted

**`src/renderer/src/components/editor/editor-pending-flush.test.ts`**

- keeps one producer per surface and independently cleans up registrations
- flushes every surface of the document at its current revision, except the asking one
- leaves an active input alone under autosave but flushes it for explicit saves

**`src/renderer/src/components/editor/removal-unsaved-editor-files.test.ts`**

- lists closing tabs whose document holds unsaved text only
- skips views without a writable document (read-only or staged diffs)
- skips a file whose shared document still has a view that stays open

**`src/renderer/src/components/editor/restored-editor-owner-save-lifecycle.test.ts`**

- quiesces and reparents the canonical document without dropping its draft
- fails closed when the canonical document is already migrating
- does not create a document when the tab has no retained document

**`src/renderer/src/components/right-sidebar/source-control-discard-confirmation.test.ts`**

- uses discard copy for modified tracked files
- says staged changes are kept for partially staged files
- handles Windows-style paths

**`src/renderer/src/lib/editor-font-zoom.test.ts`**

- follows the terminal font size when no editor size is set (legacy behavior)
- uses the editor size override when the user opts in
- falls back to 13 when neither size is set

**`src/renderer/src/lib/terminal-theme.test.ts`**

- prefers the app theme terminal colors when modes match
- ignores an override derived for the opposite mode
- keeps the selected terminal theme when following is disabled

**`src/renderer/src/runtime/sync-runtime-graph-projection-hot-path.test.ts`**

- hashes only the changed canonical document per keystroke
- matches the uncached projection byte for byte across document shapes
- invalidates the internal key when a document moves to a unified tab view state

**`src/renderer/src/store/slices/worktrees/teardown/remove-worktree-shared-records.test.ts`**

- removing one workspace keeps the shared document and its text in the other
- a removal with no prompt keeps the last view's dirty document; reopening the file joins it
- a removal closing tabs over several writes keeps every dirty document it closes

**`config/scripts/verify-dev-channel-packaging.test.mjs`**

- keeps fork Windows builds unsigned without a SignPath publisher requirement
- carries the inert uninstaller relay without a publisher requirement

**`src/main/browser/browser-session-registry.test.ts`**

- allows the dedicated code-server partition
- consults registered extra checkers, fail-closed for unclaimed partitions

**`src/main/git/repo-username.test.ts`**

- prefers the project's pinned GitHub account over config and the global gh login
- falls back to normal resolution when the pin resolver fails or returns an unsafe login

**`src/main/ipc/filesystem/filesystem-allowed-roots.test.ts`**

- authorizes a derived group workspace and revokes it when the group is removed
- does not authorize another execution host’s group root locally

**`src/main/pi/agent-status-extension-source.test.ts`**

- reports a current OMP terminal settle without waiting for its busy context
- keeps current OMP working across a todo continuation before its terminal settle

**`src/renderer/src/components/editor/csv/useCsvPendingCell.test.tsx`**

- keeps an over-limit pending cell as document text when its view closes
- marks a pending cell's session clean when another view saved its document's text

**`src/renderer/src/components/editor/editor-external-watch-path-index.test.ts`**

- matches a document and reports its deletion by canonical document id
- matches updates against retained hidden documents

**`src/renderer/src/components/editor/editor-file-save-attempt.test.ts`**

- reports success only after the canonical document save resolves
- keeps shortcut handlers non-throwing when the document write fails

**`src/renderer/src/components/editor/editor-save-queue-closed-view.test.ts`**

- a save queued behind the running one still writes the document after its view closes
- settles the document when the view left is a rich markdown view

**`src/renderer/src/components/editor/editor-self-write-registry.test.ts`**

- isolates equal paths by their owner-qualified document identities
- retains remote write echoes for the remote transport window

**`src/renderer/src/components/editor/use-editor-content-change-handler.test.tsx`**

- does not recreate a document when a pending editor detaches after its tab was closed
- retains pending text when the tab is still open but its table view detached

**`src/renderer/src/components/editor/useEditorCmdSaveRequest.test.tsx`**

- routes a command save only to the matching visible tab document
- allows an untitled tab to route Cmd/Ctrl+S to its rename-aware save callback

**`src/renderer/src/components/settings/GeneralPane.test.ts`**

- moved editor settings to the Editor pane so General no longer matches them
- includes the new editor font size setting in the Editor pane

**`src/renderer/src/components/sidebar/rendered-sidebar-worktree-order.test.ts`**

- numbers only the host page the sidebar shows
- keeps same-id workspaces on their own host pages

**`src/renderer/src/components/sidebar/useCreateProjectDefaults.test.ts`**

- restores the last successful local parent before the home default
- restores the last successful runtime parent without browsing the host home

**`src/renderer/src/components/sidebar/worktree-list-groups-nested-project-groups.test.ts`**

- keeps same-id groups and their repos separated by host
- renders groups and contents when persisted parents form a cycle

**`src/renderer/src/components/tab-bar/tab-create-menu-options.test.ts`**

- offers the scratch file action only when the local gate allows it
- includes the VSCode option only when hasNewVSCode is true

**`src/renderer/src/hooks/composer-branch-selection.test.ts`**

- does not preserve a slash typed name when the caller gate is off
- treats only Git-valid slash paths as typed branch names

**`src/renderer/src/hooks/editor-external-watch-dirty-resync.test.ts`**

- leaves a dirty document unmarked when its resync read fails
- treats the document's own just-written save as an echo, not an external change

**`src/renderer/src/lib/browser-link-destination.test.ts`**

- places hostless sources in their group and reuses hostless browser wrappers
- uses a visible browser and opens in the source group when that browser becomes hidden

**`src/renderer/src/store/slices/editor-rekey-open-files.test.ts`**

- retargets the session preserving canonical content, baseline, cursor, view, active, tab bar
- does not gate a document already showing the changed-on-disk banner

**`src/renderer/src/store/slices/ui-page-navigation.test.ts`**

- keeps the underlying view while the settings modal is open
- stays open when settings is reopened while already visible

**`src/renderer/src/store/slices/workspace-attention/workspace-unread-screen-moves-characterization.test.ts`**

- reads a restart flag on a workspace with no tabs, but not from a non-workspace view
- a completion with no subject on the active workspace marks while Tasks is showing

**`src/renderer/src/store/terminals/terminal-tab-close-providers.test.ts`**

- retires a local or SSH tab in main even when the provider kill is missed
- leaves runtime-owned tabs to their host

**`src/shared/agent-hook-listener-pi-compatible.test.ts`**

- keeps a subagent finish out of the lead state and stamps it for notification
- does not announce children that leave with the lead completion

**`src/shared/hard-wrapped-terminal-http-links.test.ts`**

- reconstructs parenthesized URLs wrapped at the cell edge with trailing cell text
- does not join the next cell word when an unparenthesized URL ends near the edge

**`tests/e2e/right-sidebar-windows-titlebar.spec.ts`**

- Right sidebar Windows titlebar spacing
- top activity buttons render inside the sidebar instead of the titlebar

**`src/main/agent-hooks/server-pi-normalization.test.ts`**

- stamps a child leaving the roster as a subagent finish for its notification

**`src/main/codex/codex-pane-launch-account.test.ts`**

- skips panes a project pinned to a non-selected account home

**`src/main/daemon/daemon-pty-adapter-daemon-recovery.test.ts`**

- skips the macOS resolver probe and preserves the daemon when it owns live sessions

**`src/main/git/status-branch-line-total-real-git.test.ts`**

- skips content-diffing files over the big-file threshold, like binaries

**`src/main/git/status-discard-and-bulk-staging.test.ts`**

- restores tracked files from the index so staged deltas survive

**`src/main/git/status-pathspec-literals.test.ts`**

- bulk stages valid paths when the selection also contains ignored paths

**`src/main/ipc/notifications-delivery-gating.test.ts`**

- delivers subagent completions only when their toggle is on

**`src/main/ipc/repos-create.test.ts`**

- stores the selected GitHub identity in repository-local config

**`src/main/menu/register-app-menu.test.ts`**

- opens the local logs folder from Help

**`src/main/orca-profiles/profile-project-session-field-disposition.test.ts`**

- removes and rekeys embedded editor tabs with their owning worktree

**`src/main/persistence/tracking-repos/persistence-repo-lifecycle.test.ts`**

- clears account overrides across a group subtree so members inherit

**`src/main/ports/local-workspace-port-scanner.test.ts`**

- keeps IPv6 loopback listeners and skips UDP and connection rows from unfiltered netstat

**`src/main/project-groups/folder-workspace-path-status.test.ts`**

- resolves a derived Group Wide folder scope

**`src/main/providers/agent-foreground-process-git-bash-launcher.test.ts`**

- refutes a command at the prompt of a bare hand-off

**`src/main/runtime/orca-runtime-terminal-retirement.test.ts`**

- durably retires an unregistered desktop tab before daemon teardown settles

**`src/main/startup/windows-shell-path-hydration.test.ts`**

- reports the probed shell and the segments it put ahead of PATH

**`src/main/window/clipboard-copied-file-paths.test.ts`**

- reads GNOME copied-files, the format Orca's own Linux file copy publishes

**`src/renderer/src/components/editor/closed-unsaved-files-toast.test.ts`**

- shows one combined notice and drops recovered text on dismissal

**`src/renderer/src/components/editor/csv/csv-preview-save-safety.test.ts`**

- never gives a paged CSV preview an editable document, so nothing can write it

**`src/renderer/src/components/editor/editor-artifact-upload.test.ts`**

- flushes and reads the latest canonical document content

**`src/renderer/src/components/editor/editor-autosave-controller.test.ts`**

- claims a document save request and treats a document removed before handling as settled

**`src/renderer/src/components/editor/editor-cmd-save-target.test.ts`**

- targets the main active editor surface when the floating panel does not own the event

**`src/renderer/src/components/editor/editor-deleted-file-reload.test.ts`**

- never claims a document that has not read the file yet or holds unsaved edits

**`src/renderer/src/components/editor/editor-save-queue-records.test.ts`**

- runs one view's Cmd+S queued behind another's in-flight write, in order

**`src/renderer/src/components/editor/editor-untitled-save-lifecycle.test.ts`**

- keeps the typed note after autosave, then a plain close

**`src/renderer/src/components/editor/rich-markdown-editor-click-routing.test.ts`**

- keeps a remote loopback link in the workspace browser

**`src/renderer/src/components/editor/rich-markdown-serialization-commit.test.ts`**

- flushes then saves the current canonical document serialization on Cmd+S (mac)

**`src/renderer/src/components/editor/use-editor-content-change-handler.undo-clean.test.tsx`**

- cleans the document when an edit is undone back to the saved text

**`src/renderer/src/components/editor/useIpynbDocumentEditing.test.tsx`**

- drops a pending cell draft when another surface advances the document

**`src/renderer/src/components/sidebar/AddRepoCreateStep.test.tsx`**

- asks for a GitHub account when multiple keyring accounts are available

**`src/renderer/src/components/sidebar/WorktreeCard.affiliate-list-mode.test.tsx`**

- keeps immutable workspace cards standard and context-menu accessible

**`src/renderer/src/components/sidebar/use-add-repo-hosted-controller.test.ts`**

- navigation handoffs close both the hosted dialog and the composer modal

**`src/renderer/src/components/sidebar/useCreateRepo.default-checkout.test.ts`**

- uses the selected GitHub account as repository-local author identity

**`src/renderer/src/components/sidebar/worktree-list-groups-same-id-host-groups.test.ts`**

- keeps each copy under its own host parent and draws the populated one

**`src/renderer/src/components/sidebar/worktree-list/navigation/folder-reveal.test.ts`**

- follows only the owning host parents when same-id group copies disagree (#30045)

**`src/renderer/src/components/tab-bar/TabBarQuickCommandsMenu.keyboard.test.ts`**

- does not register keyboard listeners while Settings is open

**`src/renderer/src/components/tab-bar/group-tab-order.test.ts`**

- uses live vscode and data studio entities for the active group

**`src/renderer/src/components/terminal-pane/terminal-link-action-routing.test.ts`**

- opens a remote loopback popover primary in the owning browser

**`src/renderer/src/components/terminal-pane/terminal-shortcut-policy.test.ts`**

- reserves Cmd+↑/↓ for Kitty TUIs and otherwise scrolls terminal history

**`src/renderer/src/components/terminal-workspace-keydown.test.ts`**

- dispatches the save request with the active editor surface id

**`src/renderer/src/hooks/useIpcEvents-agent-dashboard-shortcut.test.ts`**

- stays inert while Settings is open

**`src/renderer/src/lib/http-link-browser-placement.test.ts`**

- ignores a browser hidden behind another tab, opening a tab in the source unless splits are enabled

**`src/renderer/src/lib/http-link-modifier-routing.test.ts`**

- keeps a remote loopback link in the system browser when the modifier resolves there

**`src/renderer/src/lib/run-quick-command-in-new-tab.test.ts`**

- opens the modal host instead of a tab for modal-mode commands

**`src/renderer/src/lib/workspace-activation-path-gate.test.ts`**

- remounts a preserved folder terminal after sleep

**`src/renderer/src/lib/workspace-session-patch.test.ts`**

- derives editor session keys when canonical document content changes

**`src/renderer/src/runtime/sync-runtime-graph-key-reuse.test.ts`**

- reuses canonical document versions when only runtime pane titles change

**`src/renderer/src/runtime/web-session-tabs-sync-editor-ownership.test.ts`**

- does not borrow another host’s document or overwrite its file ID

**`src/renderer/src/runtime/web-session-tabs-sync-snapshot-batch.test.ts`**

- seeds a mirrored editor file from its own environment when another shares the id

**`src/renderer/src/store/slices/editor-preview-tab-setting.test.ts`**

- releases the working document of a replaced preview

**`src/renderer/src/store/slices/editor-session-duplicate-restore.test.ts`**

- recovers an empty combined-only draft with one real, close-protected editor tab

**`src/renderer/src/store/slices/new-markdown.test.ts`**

- same-name save clears isUntitled via clearUntitled

**`src/renderer/src/store/slices/store-session-editor-hydration.test.ts`**

- retains an unresolved owner-qualified dirty recovery document without rerouting it locally

**`src/renderer/src/store/slices/worktrees-removal-state-cleanup.test.ts`**

- keeps dirty working documents for recovery after removing their worktree

**`src/renderer/src/store/slices/worktrees-workspace-selection-state.test.ts`**

- resolves and selects the derived Group Wide workspace

**`src/renderer/src/store/slices/worktrees/teardown/removed-workspace-unsaved-files.test.ts`**

- lists a document shown by two tabs once, with its one text

**`src/shared/macos-symbolic-hotkeys.test.ts`**

- flags a Ctrl+digit tab range against captured Ctrl+digits, not the Cmd workspace range

**`src/shared/markdown-document-listing-limits.test.ts`**

- recognizes capacity errors after IPC/RPC transports drop the class

**`src/shared/repo-icon.test.ts`**

- accepts Font Awesome icons and rejects unknown styles or malformed names

**`src/shared/terminal-quick-commands.test.ts`**

- keeps modal mode only when set, so pre-mode peers still accept tab commands

**`tests/e2e/large-diff-freeze-repro.spec.ts`**

- defers a large combined diff until the user loads it (${lineCount} lines)

**`tests/e2e/project-group-manual-sort.spec.ts`**

- selects Group Wide and accepts projects dropped on the group header

**`tests/e2e/terminal-shortcuts.spec.ts`**

- Cmd+Up/Down reaches Kitty-aware TUIs as Super+arrow on macOS

## Deleted files where you only adapted existing cases (283)

<details><summary>Show</summary>

- `config/scripts/ci-dependency-download-cache.test.mjs`
- `config/scripts/dev-channel-orcad-template-workflow.test.mjs`
- `config/scripts/generate-bundled-skill-guides.test.mjs`
- `config/scripts/mac-notarization-builder-contract.test.mjs`
- `config/scripts/node-server-change-scope.test.mjs`
- `config/scripts/windows-cmd-shim-spawn-boundary.test.mjs`
- `config/scripts/workflow-ref-mirror-case-safety.test.mjs`
- `src/main/active-view-persistence-boundary.test.ts`
- `src/main/active-view-preference.test.ts`
- `src/main/agent-hooks/server-claude-statusline.test.ts`
- `src/main/browser/browser-guest-shortcut-forwarding.test.ts`
- `src/main/claude/claude-status-line-windows.test.ts`
- `src/main/git/command-runner/git-stream-admission-lifetime.test.ts`
- `src/main/git/remote.test.ts`
- `src/main/git/runner-wsl-linked-gitdir-timeout.test.ts`
- `src/main/git/status-branch-compare.test.ts`
- `src/main/git/status.test.ts`
- `src/main/github/client-issue-source.test.ts`
- `src/main/github/github-api-repository.test.ts`
- `src/main/github/github-enterprise-repository.test.ts`
- `src/main/ipc/filesystem/watchers/filesystem-watcher-lifecycle-model.test.ts`
- `src/main/ipc/filesystem/watchers/filesystem-watcher-real.test.ts`
- `src/main/ipc/github-star-telemetry.test.ts`
- `src/main/ipc/register-core-handlers/register-core-handlers.test.ts`
- `src/main/ipc/telemetry.test.ts`
- `src/main/orcad/orcad-account-services.test.ts`
- `src/main/persistence/applying-settings/persistence-right-sidebar-tab.test.ts`
- `src/main/persistence/loading-store/profile-state-maintenance.spec.ts`
- `src/main/pi/agent-status-extension-omp-lifecycle.test.ts`
- `src/main/providers/agent-foreground-process-git-bash.win32.test.ts`
- `src/main/providers/windows-shell-args.test.ts`
- `src/main/runtime/rpc/methods/client-ui.test.ts`
- `src/main/runtime/rpc/methods/repo.test.ts`
- `src/main/startup/codex-hook-startup-wiring.test.ts`
- `src/main/startup/main-process-ready-duplicate-pty-repair.test.ts`
- `src/main/telemetry/validator.test.ts`
- `src/main/updater-agent-state-rules-release.test.ts`
- `src/main/updater-latest-stable-feed.test.ts`
- `src/main/updater-linux-package-recovery-actions.test.ts`
- `src/main/updater-prerelease-feed-readiness.test.ts`
- `src/main/updater-prerelease-feed.test.ts`
- `src/main/updater-release-builds.test.ts`
- `src/main/updater.build-channel-selection.test.ts`
- `src/main/updater.check-failure.test.ts`
- `src/main/updater.check-preflight.test.ts`
- `src/main/updater.feed-attempt-lifetime.test.ts`
- `src/main/updater.headless-serve-install.test.ts`
- `src/main/updater.install-failure-cause.test.ts`
- `src/main/updater.mac-install.test.ts`
- `src/main/updater.prerelease-fallback.test.ts`
- `src/main/updater.publishing-window-feed.test.ts`
- `src/main/window/createMainWindow-markdown-editor-focus.test.ts`
- `src/main/window/createMainWindow-renderer-crash-recovery.test.ts`
- `src/main/window/createMainWindow-zoom-and-tab-switch-shortcuts.test.ts`
- `src/renderer/src/app-shell/app-command-handlers-child-workspaces.test.ts`
- `src/renderer/src/app-shell/app-command-handlers-tab-rename.test.ts`
- `src/renderer/src/app-shell/app-command-handlers-workspace-delete.test.ts`
- `src/renderer/src/app-shell/startup-actions-selector.test.ts`
- `src/renderer/src/app-shell/startup-window-frame-parity.test.ts`
- `src/renderer/src/app-shell/visible-review-reporting.test.ts`
- `src/renderer/src/components/UpdateCard.error-card.test.tsx`
- `src/renderer/src/components/activity/activity-clear-completed-state-lifetime.test.ts`
- `src/renderer/src/components/dashboard/agent-dashboard-open-mode.test.ts`
- `src/renderer/src/components/diff-comments/useDiffCommentDecorator.range-selection.test.tsx`
- `src/renderer/src/components/editor/EditorContent.markdown-classification.test.tsx`
- `src/renderer/src/components/editor/EditorContent.test.tsx`
- `src/renderer/src/components/editor/EditorEditFileSurface.monaco-containment.test.tsx`
- `src/renderer/src/components/editor/EditorPanel.markdown-classification-memoization.test.tsx`
- `src/renderer/src/components/editor/EditorPanelShell.header.test.tsx`
- `src/renderer/src/components/editor/IpynbCellEditor.external-sync.test.tsx`
- `src/renderer/src/components/editor/MonacoEditor.content-owner.test.tsx`
- `src/renderer/src/components/editor/MonacoEditor.font-family.test.tsx`
- `src/renderer/src/components/editor/MonacoEditor.owner-view-state.test.tsx`
- `src/renderer/src/components/editor/MonacoEditor.system-theme.test.tsx`
- `src/renderer/src/components/editor/RichMarkdownEditor.focus-leave.test.tsx`
- `src/renderer/src/components/editor/closed-editor-model-lifetime.test.ts`
- `src/renderer/src/components/editor/combined-diff/browse-files/use-combined-diff-tree-navigation.test.ts`
- `src/renderer/src/components/editor/combined-diff/remember-view/use-combined-diff-view-restore.test.tsx`
- `src/renderer/src/components/editor/combined-diff/resolve-changes/combined-diff-section-cache-match.test.ts`
- `src/renderer/src/components/editor/combined-diff/resolve-changes/combined-diff-section-scaling.test.tsx`
- `src/renderer/src/components/editor/combined-diff/scroll-viewport/combined-diff-restore-signal-equivalence.test.tsx`
- `src/renderer/src/components/editor/csv/CsvViewer.editing.test.tsx`
- `src/renderer/src/components/editor/diff-section-layout.test.ts`
- `src/renderer/src/components/editor/editor-file-save-utf8-conversion.test.ts`
- `src/renderer/src/components/editor/editor-git-discard-other-workspace.test.ts`
- `src/renderer/src/components/editor/editor-model-owner.test.ts`
- `src/renderer/src/components/editor/editor-panel-render-model.test.ts`
- `src/renderer/src/components/editor/editor-restored-tab-conflict-scan.recheck.test.ts`
- `src/renderer/src/components/editor/editor-save-large-paste.test.ts`
- `src/renderer/src/components/editor/editor-save-lossless-baseline.test.ts`
- `src/renderer/src/components/editor/editor-save-user-named-tab.test.ts`
- `src/renderer/src/components/editor/editor-shortcuts.test.ts`
- `src/renderer/src/components/editor/large-markdown-render-freeze.test.tsx`
- `src/renderer/src/components/editor/markdown-preview-annotation-shortcut.test.ts`
- `src/renderer/src/components/editor/rich-markdown-editor-config.test.ts`
- `src/renderer/src/components/editor/rich-markdown-key-handler.test.ts`
- `src/renderer/src/components/editor/rich-markdown-tab-key-handler.test.ts`
- `src/renderer/src/components/editor/use-monaco-editor-mount.cursor-owner.test.tsx`
- `src/renderer/src/components/editor/useEditorPanelExternalContentEvents.cross-workspace.test.tsx`
- `src/renderer/src/components/editor/useEditorPanelExternalContentEvents.test.tsx`
- `src/renderer/src/components/editor/useEditorPanelFileLoadRetry.host-connection.test.tsx`
- `src/renderer/src/components/editor/useEditorPanelFloatingTabContentState.test.tsx`
- `src/renderer/src/components/editor/useEditorPanelHostUnresolvedContentState.test.tsx`
- `src/renderer/src/components/editor/useEditorPanelRemoteSiblingContentState.test.tsx`
- `src/renderer/src/components/editor/useEditorPanelVisibilityContentState.test.tsx`
- `src/renderer/src/components/editor/useRichMarkdownEditorInstance.test.tsx`
- `src/renderer/src/components/editor/useRichMarkdownProgrammaticSync.test.ts`
- `src/renderer/src/components/floating-terminal/FloatingTerminalPanel.behavior.test.tsx`
- `src/renderer/src/components/floating-terminal/FloatingTerminalPanel.bounds.spec.tsx`
- `src/renderer/src/components/floating-terminal/use-floating-terminal-close-actions.test.tsx`
- `src/renderer/src/components/native-chat/NativeChatInlineVisual.link-placement.test.tsx`
- `src/renderer/src/components/native-chat/NativeChatInlineVisual.open-as-file.test.tsx`
- `src/renderer/src/components/native-chat/native-chat-tab-directory.test.ts`
- `src/renderer/src/components/native-chat/use-native-chat-skills.test.ts`
- `src/renderer/src/components/onboarding/use-onboarding-flow-persistence.test.ts`
- `src/renderer/src/components/pull-request-page/files/combined-diff-section-index.test.tsx`
- `src/renderer/src/components/right-sidebar/file-explorer-delete-editor-owner.test.tsx`
- `src/renderer/src/components/right-sidebar/right-sidebar-titlebar-drag-regions.render.test.tsx`
- `src/renderer/src/components/right-sidebar/source-control-split-open.test.ts`
- `src/renderer/src/components/right-sidebar/source-control/commit/source-control-discard-editor-owner.test.tsx`
- `src/renderer/src/components/right-sidebar/source-control/listing/section-action-buttons.test.tsx`
- `src/renderer/src/components/right-sidebar/source-control/panel/use-panel-view-state.test.tsx`
- `src/renderer/src/components/right-sidebar/useFileDeletion.save-refusal.test.tsx`
- `src/renderer/src/components/right-sidebar/useFileDeletion.trash-failure.test.tsx`
- `src/renderer/src/components/right-sidebar/useFileExplorerImport.os-file-drop.test.tsx`
- `src/renderer/src/components/right-sidebar/useFileSearchRunner.test.tsx`
- `src/renderer/src/components/settings/AppearancePane.test.tsx`
- `src/renderer/src/components/settings/BrowserPane.search-catalog.test.tsx`
- `src/renderer/src/components/settings/GeneralPane.section-lifetime.test.tsx`
- `src/renderer/src/components/settings/NodeDistMirrorDialog.test.tsx`
- `src/renderer/src/components/settings/repository/RepositoryPane.test.ts`
- `src/renderer/src/components/sidebar/AddRepoDialogStepContent.test.tsx`
- `src/renderer/src/components/sidebar/DeleteWorktreeDialog.unsaved-edits.test.tsx`
- `src/renderer/src/components/sidebar/ImportedWorktreesVisibilityLine.test.tsx`
- `src/renderer/src/components/sidebar/NewExternalWorktreesInboxLine.test.tsx`
- `src/renderer/src/components/sidebar/Sidebar.test.tsx`
- `src/renderer/src/components/sidebar/WorktreeList.card-memo-stability.test.tsx`
- `src/renderer/src/components/sidebar/WorktreeList.folder-workspace-rows.test.ts`
- `src/renderer/src/components/sidebar/WorktreeList.lineage-agent-expansion-coupling.test.tsx`
- `src/renderer/src/components/sidebar/WorktreeList.lineage-child-real-card.test.tsx`
- `src/renderer/src/components/sidebar/WorktreeList.status-lane-lineage-drop.test.tsx`
- `src/renderer/src/components/sidebar/delete-worktree-flow.test.ts`
- `src/renderer/src/components/sidebar/folder-workspace-delete.test.ts`
- `src/renderer/src/components/sidebar/project-header-drag-commit.test.ts`
- `src/renderer/src/components/sidebar/worktree-list-groups-project-groups.test.ts`
- `src/renderer/src/components/sidebar/worktree-list-groups-project-host-setups.test.ts`
- `src/renderer/src/components/sidebar/worktree-list/grouping/build-rows.test.ts`
- `src/renderer/src/components/sidebar/worktree-list/grouping/cross-project-lineage.test.ts`
- `src/renderer/src/components/sidebar/worktree-list/navigation/use-reveal-requests.test.tsx`
- `src/renderer/src/components/sidebar/worktree-list/viewport/sticky-headers.test.ts`
- `src/renderer/src/components/status-bar/mergeSnapshotAndSessions.test.ts`
- `src/renderer/src/components/status-bar/use-workspace-space-decision-projection.test.tsx`
- `src/renderer/src/components/status-bar/workspace-space-presentation.test.ts`
- `src/renderer/src/components/tab-bar/EditorFileTab.test.tsx`
- `src/renderer/src/components/tab-bar/QuickLaunchButton.launch-status.test.tsx`
- `src/renderer/src/components/tab-bar/recent-tab-switching.test.ts`
- `src/renderer/src/components/tab-bar/tab-title-tooltip.test.tsx`
- `src/renderer/src/components/tab-group/useTabGroupTabCloseCommands.structured-session.test.ts`
- `src/renderer/src/components/tab-group/useTabGroupTabCloseCommands.test.tsx`
- `src/renderer/src/components/tab-group/useTabGroupWorkspaceModel.focus.test.ts`
- `src/renderer/src/components/tab-group/workspace-tab-close-commands.floating-reclaim.test.ts`
- `src/renderer/src/components/use-terminal-editor-close-queue.reveal.test.tsx`
- `src/renderer/src/components/worktree-jump-palette-browser-navigation.test.tsx`
- `src/renderer/src/hooks/editor-external-watch-background-trim.test.ts`
- `src/renderer/src/hooks/editor-external-watch-overflow.test.ts`
- `src/renderer/src/hooks/useEditorExternalWatch-shared-root.test.tsx`
- `src/renderer/src/hooks/useEditorExternalWatch-switch-back.test.tsx`
- `src/renderer/src/hooks/zoom-routing.test.ts`
- `src/renderer/src/lib/agent-startup-delayed-delivery-perf.test.ts`
- `src/renderer/src/lib/browser-link-open-layout-owner.test.ts`
- `src/renderer/src/lib/browser-link-open.test.ts`
- `src/renderer/src/lib/execute-open-editor-path-move.test.ts`
- `src/renderer/src/lib/file-preview-link-open.test.ts`
- `src/renderer/src/lib/host-mirror-handle-gap-snapshot-lifetime.test.ts`
- `src/renderer/src/lib/http-link-destinations.test.ts`
- `src/renderer/src/lib/http-link-routing-store.test.ts`
- `src/renderer/src/lib/http-link-source-placement.test.ts`
- `src/renderer/src/lib/rename-user-named-tab-access.test.ts`
- `src/renderer/src/lib/tab-number-shortcuts.test.ts`
- `src/renderer/src/lib/workspace-activation-terminal-focus.test.ts`
- `src/renderer/src/lib/workspace-directory.test.ts`
- `src/renderer/src/lib/workspace-session-browser-history.test.ts`
- `src/renderer/src/lib/workspace-session-liveness.test.ts`
- `src/renderer/src/lib/workspace-session.test.ts`
- `src/renderer/src/lib/worktree-activation-reveal.test.ts`
- `src/renderer/src/runtime/file-explorer-delete-owner-provenance.test.ts`
- `src/renderer/src/runtime/local-structured-session-empty-worktree-visibility.test.ts`
- `src/renderer/src/runtime/local-structured-session-tabs-sync.test.ts`
- `src/renderer/src/runtime/local-structured-session-unverifiable-inventory.test.ts`
- `src/renderer/src/runtime/remote-host-file-delete-repro.test.ts`
- `src/renderer/src/runtime/remote-server-parity.test.ts`
- `src/renderer/src/runtime/server-layout-editor-handover.test.ts`
- `src/renderer/src/runtime/sync-runtime-graph-automation-leaf.test.ts`
- `src/renderer/src/runtime/sync-runtime-graph-browser.test.ts`
- `src/renderer/src/runtime/sync-runtime-graph-main-listed-panes.test.ts`
- `src/renderer/src/runtime/sync-runtime-graph-parked-leaf.test.ts`
- `src/renderer/src/runtime/sync-runtime-graph-payload-partition.test.ts`
- `src/renderer/src/runtime/sync-runtime-graph-project-sections.test.ts`
- `src/renderer/src/runtime/sync-runtime-graph-publication-cost.test.ts`
- `src/renderer/src/runtime/sync-runtime-graph-scheduling.test.ts`
- `src/renderer/src/runtime/sync-runtime-graph-terminal-group-grid-sizes.test.ts`
- `src/renderer/src/runtime/sync-runtime-graph-terminal-layout.test.ts`
- `src/renderer/src/runtime/sync-runtime-graph.test.ts`
- `src/renderer/src/runtime/sync-runtime-graph/mirrored-editor-tab-persistence.test.ts`
- `src/renderer/src/runtime/web-session-open-files-batch-equivalence.test.ts`
- `src/renderer/src/runtime/web-session-structured-tab-focus.test.ts`
- `src/renderer/src/runtime/web-session-tabs-sync-editor-tabs.test.ts`
- `src/renderer/src/runtime/web-session-tabs-sync-mirror-identity.test.ts`
- `src/renderer/src/runtime/web-session-tabs-sync-mirrored-draft-close.test.ts`
- `src/renderer/src/runtime/workspace-layout-frame-sync.test.ts`
- `src/renderer/src/store/host-twin-worktree-purge.test.ts`
- `src/renderer/src/store/react-commit-cascade-write-probe.test.ts`
- `src/renderer/src/store/selectors.test.ts`
- `src/renderer/src/store/slices/editor-close-document-siblings.test.ts`
- `src/renderer/src/store/slices/editor-close-file-cleanup.test.ts`
- `src/renderer/src/store/slices/editor-hydration-scaling.test.ts`
- `src/renderer/src/store/slices/editor-layout-owner-records.test.ts`
- `src/renderer/src/store/slices/editor-open-diff.test.ts`
- `src/renderer/src/store/slices/editor-read-only-tabs.test.ts`
- `src/renderer/src/store/slices/editor-tab-layout-owner.test.ts`
- `src/renderer/src/store/slices/editor/tabs/open-file-layout-view.test.ts`
- `src/renderer/src/store/slices/project-removal-host-twin-state.test.ts`
- `src/renderer/src/store/slices/purge-stale-runtime-host-state.test.ts`
- `src/renderer/src/store/slices/repos-project-groups.test.ts`
- `src/renderer/src/store/slices/restored-editor-owner-layout-owner.test.ts`
- `src/renderer/src/store/slices/restored-editor-owner-reparent.test.ts`
- `src/renderer/src/store/slices/server-editor-file-restart-identity.test.ts`
- `src/renderer/src/store/slices/settings.test.ts`
- `src/renderer/src/store/slices/terminal-tab-retirement-store.test.ts`
- `src/renderer/src/store/slices/ui-hydration-view-layout.test.ts`
- `src/renderer/src/store/slices/worktrees-purge-terminal-state.test.ts`
- `src/renderer/src/store/slices/worktrees-unread-state.test.ts`
- `src/renderer/src/web/web-preload-api-ui.test.ts`
- `src/shared/git-branch-line-total.test.ts`
- `src/shared/keybindings-conflicts.test.ts`
- `src/shared/keybindings-default-bindings.test.ts`
- `src/shared/keybindings-digit-index.test.ts`
- `src/shared/keybindings-terminal-context.test.ts`
- `src/shared/localhost-worktree-labels.test.ts`
- `src/shared/release-channel.test.ts`
- `src/shared/sidebar-list/sidebar-feed-rows.test.ts`
- `src/shared/telemetry-events.test.ts`
- `src/shared/window-shortcut-policy-ime-process.test.ts`
- `src/shared/window-shortcut-policy.test.ts`
- `tests/e2e/combined-diff-invalidation-freeze-repro.spec.ts`
- `tests/e2e/combined-diff-scroll-restore.spec.ts`
- `tests/e2e/completed-worker-retirement-resume.spec.ts`
- `tests/e2e/csv-table-editing.spec.ts`
- `tests/e2e/csv-url-links.spec.ts`
- `tests/e2e/desktop-window-mobile-markdown.spec.ts`
- `tests/e2e/diff-note-layout.spec.ts`
- `tests/e2e/editor-lean-highlighting.spec.ts`
- `tests/e2e/editor-media-playback-position.spec.ts`
- `tests/e2e/editor-model-host-isolation.spec.ts`
- `tests/e2e/editor-tab-selection-restore.spec.ts`
- `tests/e2e/editor-zig-highlighting.spec.ts`
- `tests/e2e/file-explorer-copy-file-windows.spec.ts`
- `tests/e2e/file-explorer-linked-watch-refresh.spec.ts`
- `tests/e2e/file-explorer-name-filter.spec.ts`
- `tests/e2e/file-explorer-watch-refresh.spec.ts`
- `tests/e2e/github-created-issue-start-prefill.spec.ts`
- `tests/e2e/golden-quit-relaunch-session.spec.ts`
- `tests/e2e/golden-terminal-file-link.spec.ts`
- `tests/e2e/large-markdown-preview.spec.ts`
- `tests/e2e/large-markdown-table-preview.spec.ts`
- `tests/e2e/markdown-explorer-find-focus.spec.ts`
- `tests/e2e/paired-desktop-server-editor-handover.spec.ts`
- `tests/e2e/paired-preview-address-bar-convergence.spec.ts`
- `tests/e2e/paired-remote-html-preview-local-render.spec.ts`
- `tests/e2e/paired-remote-large-file-open.spec.ts`
- `tests/e2e/remote-terminal-tab-retirement.unit.test.ts`
- `tests/e2e/rich-markdown-link-bubble-stacking.spec.ts`
- `tests/e2e/session-tabs-decorative-title-fanout.unit.test.ts`
- `tests/e2e/source-control-pr-generation-switch.spec.ts`
- `tests/e2e/source-control-pr-linked-issue-ai.spec.ts`
- `tests/e2e/sparse-explorer-proof.spec.ts`
- `tests/e2e/ssh-orcad-browser-drop-owner.spec.ts`
- `tests/e2e/ssh-orcad-editor-drafts-migration.spec.ts`
- `tests/e2e/ssh-orcad-terminal-root-owner.spec.ts`
- `tests/e2e/terminal-pane-title-strip-placement.spec.ts`
- `tests/e2e/terminal-scroll-intent-follow.spec.ts`
- `tests/e2e/terminal-sleep-wake-restore.spec.ts`
- `tests/e2e/update-install-renderer-checkpoint-recovery.spec.ts`

</details>
