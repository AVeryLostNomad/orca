# projects-data: projects, groups, worktrees, persistence, Cmd+J

No conflict markers are left in the slice.

## Fork features

| Feature                                                                                            | After merge  | What upstream changed around it                                                                                                                                              |
| -------------------------------------------------------------------------------------------------- | ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Group Wide workspace (a group has a folder and can open agents and terminals)                      | Adapted      | Upstream added many new places that look a folder workspace up. The Group Wide row is now derived in the shared resolver, so those places find it without separate handling. |
| Group colour, icon, account pins                                                                   | Kept         | Groups gained `hookSettings`, `rootProjectOrder` and a batch update call. Icons also go over RPC; pins stay on this computer, as before.                                     |
| Slower group writes cannot undo newer ones                                                         | Adapted      | Upstream sends all group edits through one batch call. The fork's ordering now lives in that call, so drag reorders get it too.                                              |
| Create project: GitHub account and author identity                                                 | Kept         | Upstream added a Git/Folder choice. The account picker shows for Git only.                                                                                                   |
| Create project: opens the default checkout, remembers the last folder per host                     | Kept         | Upstream suggests the host's Workspace Directory. The remembered folder wins over it.                                                                                        |
| Prototypes (create, promote, remove)                                                               | Kept         | The IPC is registered through upstream's backend catalog, so it should also work with the "desktop core owner" switch on (not run).                                          |
| Per-project GitHub, Claude and Codex accounts                                                      | Kept         | Upstream's account linking sits beside it.                                                                                                                                   |
| Orca profiles                                                                                      | Kept         | Upstream added a rule for what a workspace removal clears. VS Code and Data Studio tabs now have one.                                                                        |
| VS Code, Data Studio and notes tabs in saved sessions                                              | Kept         | Session code was split into new files; the fork's fields were added to each.                                                                                                 |
| Cmd+J: Files section, Cmd+P file mode, quick AI, quick commands, automations, Command Bar settings | Adapted      | Upstream rebuilt the palette (loading skeleton, bots with `@`, extra sections).                                                                                              |
| Unsaved files offered back when a workspace is removed                                             | Kept         | Uses the fork's `workingDocuments`.                                                                                                                                          |
| Context menu: Merge into, Rebase onto, Remove Prototype, Group Wide menu                           | Kept         | Upstream's faster menu is used for all of them.                                                                                                                              |
| Star prompt removed                                                                                | Kept removed | Upstream had added it to new startup files; those were cleaned as well.                                                                                                      |

## Upstream alternatives worth a look

- **Multi-repo projects (#58069, #58175).** A group can be upgraded to one project with task folders spanning several repos, shared Source Control and project secrets. The fork's Group Wide works on any group with no upgrade, but has no per-task folders. They coexist. Keep both, and try the upgrade on one group.
- **Group ordering across hosts (#39816)** and **setup scripts for group folders (#41744).** The fork had neither. Both are in.
- **Workspace Directory suggestion in Create project (#43746).** Used only when no folder is remembered yet.
- **More than one GitHub account (#46266).** Upstream links accounts app-wide; the fork pins one per project or group. Keep the fork's pins.

## Judgement calls

- `src/shared/folder-workspaces/folder-workspace-execution-host.ts:73`: Group Wide rows are derived here. If the same group id exists on two computers and the caller names neither, the result is now "ambiguous"; the fork took the first. Risk: low.
- `src/shared/project/groups/project-groups.ts:245`: callers that omit the host now use the root group's own host. Otherwise nested groups on SSH hosts were missed.
- `src/renderer/src/store/project-groups/project-group-batch-update.ts:33`: fork write ordering merged into upstream's batch call. `project-group-owner-writes.ts` is gone.
- `src/renderer/src/components/worktree-jump/worktree-jump-palette-surface.tsx:169`: upstream uses Tab to open the filter, while the fork's quick AI row says "Tab to ask your agent" but never handled Tab. Tab now asks the agent when that row shows, and opens the filter otherwise.
- `src/renderer/src/components/worktree-jump/use-worktree-jump-palette-bot-scope.ts:47`: `@` does not switch to bots in Cmd+P file mode, so paths like `@types/node` can be typed.
- `src/renderer/src/components/worktree-jump/state/use-worktree-jump-palette-local-state.ts:32`: file mode no longer runs task search or offers Create worktree.
- `src/renderer/src/components/worktree-jump/results/use-worktree-jump-palette-list-entries.ts:252`: with nothing typed, bots lead the list but the first quick command keeps the default selection.
- `src/shared/repository/creation/repo-create-failure-copy.ts:13`: upstream's translated text for a missing Git identity is used. The fork's hint, "Connect a GitHub account in Orca", is gone from that message.
- `src/renderer/src/runtime/workspace-cleanup/unsaved-editor-host-report.ts:84`: upstream's report of unsaved files to automatic cleanup now reads `workingDocuments`. Without this, cleanup would not know about unsaved edits.

## Given up from upstream

- The star prompt, including its new clean-run rule.
- Upstream's `editorBufferKeepRequest` handling in workspace removal. The fork keeps unsaved documents in the store instead.

## Needs attention

**Tests run (targeted only)**

- Main process and shared: 375 of 376 passed. The failure is `backend-desktop-state-ipc.test.ts`, which cannot spy on `fs/promises.readFile` in ESM.
- Renderer: 497 of 497 passed. The editor slice still had conflict markers, so those files were read as the fork's side through a temporary config, `(temporary file)`. Rerun with the normal config once that slice is done.
- A later run over navigation, browser tabs and automation runs passed 114 of 115. The failure is `store/slices/ui/task-open-act.test.ts` ("spends an entry left for Settings"), in the shell-chrome slice. I suspect the fork's Settings no longer changes the active view, but did not confirm it.
- Nothing was tried in the running app.

**Saved data**

- New test `src/main/persistence/fork-profile-fields-round-trip.test.ts` loads a profile with the fork's repo, group, session, settings and sidebar fields, saves it, and finds them unchanged.
- The other direction, opening a merged profile in today's `stable`, was not tested.

**For other slices**

- `src/renderer/src/runtime/runtime-editor-tab-publish.ts:77` (editor) imports `./runtime-rpc-client`, which no longer exists. Its test has the same import.
- `src/renderer/src/components/sidebar/worktree-list/listing/host-status-test-fixtures.ts:115` (sidebar) lacked `includeGroupWideWorkspaces` when last checked.
- `FloatingTerminalPanel.notes-tab.spec.tsx` imported `Tab` from a wrong path when last checked.

**Before committing**

- Fork-only files are on disk but not in the git index, including `src/shared/project-group-workspace.ts`, `project-group-update-coordinator.ts` and `log-slow-removal-step.ts`. They need `git add`.

**Known limits, same as in `stable`**

- A few lookups still ignore Group Wide: the custom-folder check when launching an agent, AI Vault resume, and the Markdown document list.

## Dropped-line audit

All 40 listed files were checked against `stable`. Nothing was lost, so nothing was restored and no code changed. the typecheck reports 0 errors on the audited paths.

| Missing name                                                | Where the behaviour is now                                                                                                                                                                      |
| ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `onProjectAccountPinsChanged`                               | Was a wrapper around `prewarmGithubAccountTokens()`. `ipc/repos/project-group-handlers.ts` calls that directly on group update, on clearing pins below a group, and on upstream's batch update. |
| `initializeEmptyGitRepo`                                    | `initializeCreatedGitRepo` in `runtime/repositories/repository-git-init.ts`, used by local create, RPC create and prototypes.                                                                   |
| `findProjectGroupWorkspaceWorktree`                         | `resolveQualifiedIndexedFolderWorkspace`, called from `detected-worktree-meta.ts`. The derived row is cached in `folder-workspace-record-index.ts`.                                             |
| `belongsToExecutionHost`                                    | The `isOnHost` check in `folder-workspace-connection.ts:39`.                                                                                                                                    |
| `getGroupWideWorkspaceCandidateRepos`, `rootGroupHostId`    | `src/shared/folder-workspaces/folder-workspace-candidate-repos.ts`: the same-host filter and `getRootGroupHostId`.                                                                              |
| `PROTOTYPE_IPC_CHANNELS` and the clear-pins `removeHandler` | Both are in `REPO_CATALOG_IPC_INVOKE_CHANNELS`, which `ipc/repos.ts:22` clears when the window is recreated.                                                                                    |
| Account pin checks on project update                        | `ipc/repos/repo-account-updates.ts`.                                                                                                                                                            |
| `projectGroups` in Activity threads                         | `activity/threads/use-agent-pane-thread-store-data.ts:125`.                                                                                                                                     |
| `useBodyOverlayFlag`                                        | Upstream's `body-overlay-attributes.ts` sets the same body attribute from the `data-onboarding-overlay` marker.                                                                                 |

Two of these were also run in a throwaway test, which passed:

- A chosen author identity is used for the first commit and saved in the new repo, even with other `GIT_AUTHOR_*` values set.
- Renaming a group leaves its account pins alone, and clearing a pin still gets through.

Deliberately gone:

- The "Connect a GitHub account in Orca" hint in the missing Git identity message (see Judgement calls).
- The star prompt call at the end of onboarding, which the fork had already removed.
- `getFolderWorkspace` falling back to the raw folder list in `runtime-workspace-session-controller.ts`. The store method always exists in the app; only partial test stores lacked it.

## Files edited outside the slice

- Main: `backend/backend-catalog-ipc-registration.ts` and its test, `prototypes/*`, `ipc/repos/prototype-handlers.ts`, `runtime/repositories/repository-git-init.ts` (replaces the deleted `git/initialize-empty-repo.ts`), `core-desktop/*`, `profile-preferences.ts`, `terminal-list-host-scope.ts`, `folder-scan-group-reuse.ts`, `browser-host-workspaces.ts`, `window-session-write.test.ts`; `star-nag/` deleted.
- Shared: `backend-worktree-ipc-channels.ts`, `folder-host-group-index.ts`, `folder-workspace-source-repos.ts`, `browser-session-partition.ts`, `floating-workspace-id.ts` and the files that import the constants moved there; `feature-education/star-nag/` deleted.
- Renderer: `cmd-j/quick-ai.ts` and its test, `use-command-bar-project-priority.ts`, `project-group-batch-update.ts`, `removed-runtime-host-surface-purge.ts`, `unsaved-editor-host-report.ts`, `workspace-cleanup-remote-host-invariants.test.ts`, `workspace-navigation-history.ts`, `workspace-navigation-live-entry.ts`, `workspace-catalog-absence.ts`, `workspace-row-owner-host.ts`, `use-add-repo-windows-drive-refusal.tsx`, `AddRepoSteps.fixture.tsx`, `use-removal-unsaved-files.ts`, `WorktreeContextMenuPopup.tsx`, `WorktreeContextMenuDeleteItems.tsx`, `use-complete-git-repo-add.test.ts`. Deleted: `use-add-repo-dialog-reset.ts`, `ReadOnlyWorkspaceContextMenuView.tsx`, `WorktreeContextMenuFrame.tsx`.
