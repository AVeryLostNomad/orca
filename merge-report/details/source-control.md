# Source control slice

Checked at the end, on the slice's live files plus the files I touched outside it:

- No conflict markers.
- `sem` reports 0 errors in both the `node` and `tc.web` programs.
- Tests pass for `src/main/git`, `src/main/github`, `src/shared/git`, `src/shared/github`, `src/packages/process-host`, `src/main/worker-thread-child-process`, `src/main/ipc/{source-control,repos}`, `right-sidebar` and `settings/repository`. One blame test needs a clean environment (see Needs attention).
- `src/renderer/src/lib/review-working-file.test.ts` has 2 failures (see Needs attention).

Nothing was run in the app, and nothing was run on Windows.

## Fork features

| Feature                                                             | After merge                                                                                                                                                                                   | What upstream changed                                                       |
| ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| One GitHub account per project or group                             | Kept. Order: project pin, nearest group pin, then the older per-repo gh login. The result is written into `repo.ghAccount` when a project is loaded, so upstream's own account checks use it. | Has its own per-repo gh login binding and its own settings section.         |
| Account settings UI                                                 | Kept. GitHub account is under Project > Source Control & GitHub. Claude/Codex accounts are under Agent trust & browser. An older gh binding now shows in the picker and can be cleared.       | Split project settings into subpages.                                       |
| No fallback to another account                                      | Stricter. An unavailable account now stops gh calls and git network commands with a message. The fork used the machine's login for git here. Tested with real git.                            | Only fails closed for its gh binding.                                       |
| Account in terminals                                                | Kept. A new terminal waits up to 3 s for the token, so the first one no longer misses it.                                                                                                     | Moved terminal environment setup.                                           |
| Account for new projects and commit identity                        | Kept. The missing-handler bug has a test again.                                                                                                                                               | Loads these handlers lazily.                                                |
| Stash UI                                                            | Kept: list, files, stash, apply, delete. Open editors are now saved and held while a stash is made.                                                                                           | No stash UI.                                                                |
| Move changes to another worktree                                    | Kept. Only worktrees on the same host are offered, and editors are held during the move.                                                                                                      | No equivalent.                                                              |
| Single click opens a diff, double click opens the file              | Kept, including for commit files.                                                                                                                                                             | Opens added Markdown as a file; Source Control rows here still open a diff. |
| Committed and Stashes collapsed by default                          | Kept.                                                                                                                                                                                         | Starts everything expanded.                                                 |
| Right-click to copy the branch name                                 | Kept, on the new branch picker.                                                                                                                                                               | Branch name is now a picker.                                                |
| Cmd-J source control commands                                       | Kept.                                                                                                                                                                                         | No equivalent.                                                              |
| Sidebar drawer, Unity tab, per-panel crash recovery                 | Kept.                                                                                                                                                                                         | Rebuilt the sidebar shell.                                                  |
| Font Awesome project icons and icon search                          | Kept, beside upstream's Letters tab.                                                                                                                                                          | Added letter icons.                                                         |
| Git speed and freeze fixes                                          | Kept: big-file line-count limit, read states in file diffs, slow-spawn and slow-PATH-folder logging.                                                                                          | Moved Windows process launching to a worker thread.                         |
| Windows worktree removal by rename first                            | Kept, tried before upstream's removal.                                                                                                                                                        | New removal with identity checks, which still apply.                        |
| Push after the remote branch was deleted, clear stale-lease message | Kept. Tested with real git.                                                                                                                                                                   | Shows git's raw output.                                                     |

## Upstream alternatives worth a look

- **Git Graph tab and commit scope menu** replace the commit history list at the bottom of Source Control. I took upstream's version.
- **Windows process launching:** upstream's worker-thread system replaces the fork's own. It covers the same cases and more.
- **Cloud GitHub accounts for bots (#46266)** are unrelated to gh accounts. Both are kept.

## Judgement calls

- A project without its own account, nested inside a project that has one, now uses the default account. The fork used the outer project's account.
- The stash list is hidden while viewing a single commit.
- The VS Code workspace file setting now sits under Worktrees & files.
- Font Awesome folder icons are not sent to phones, which have no such font.
- I replaced fork tests that relied on removed internals: `runner-git-account-credential`, the lease fallback, and the author identity IPC test.

## Given up from upstream

- Its GitHub account settings section (the fork had already removed it).
- The base branch name no longer appears in the Source Control header. This is upstream's design, so the fork's `branch → base` row is gone.

## Needs attention

1. **`review-working-file.test.ts` (main-terminal's file), 2 failures. I did not find the cause of the first.**
   - Reopening a file with unsaved text leaves its tab with `isDirty: false` while its document is still dirty. This may be a real editor bug.
   - The second expects an active file, but the test has no `window`, which upstream's new tab opening needs.
2. **Windows is untested:** worktree removal, process launching, and the account environment passed to WSL.
3. **Signed-out accounts in terminals:** the terminal gets no token, so `gh` typed there uses gh's active login. The fork did this too.
4. **`git-blame-utf8-encoding.test.ts` fails inside an Orca terminal** because the terminal sets `GIT_AUTHOR_NAME`. It passes with the `GIT_AUTHOR_*` and `GIT_COMMITTER_*` variables unset.
5. `main-process-preflight.ts` must keep `setSpawnObserver(recordSubprocessSpawn)` installed, or slow-spawn logging stops.
6. `onDirSearched` in `command-path-resolver.ts` is now used only by its test.
7. Errors seen in other slices' files during earlier checks, not rechecked:
   - `teammate-view-paired-path.test.tsx` uses the removed `editorDrafts`.
   - `bot-open-routing-listener.test.ts` has a view type mismatch.
   - `right-sidebar/ai-vault/session-actions/*`, `structured-agent-session-host-status-feed.ts` and `runtime-automation-service.ts` had `unknown` or `undefined` type errors.
8. One Windows case was removed from `worktree-trash-removal-real-git.test.ts`, because the function it tested is gone.

### Edited outside the slice list

- **Main:** `repo-hydration.ts`, `repo-lifecycle-delegates.ts`, `runtime-construction.ts`, `runtime-store-contract.ts`, `github-project-account.ts`, `rate-limit.ts`, `check-job-log-execution.ts`, `lazy-github-secondary-handlers.ts`, `spawn-host-env.ts`, `local-configure.ts`, `unity-tool-process.ts`
- **Shared and packages:** `git-credential-prompt-env.ts`, `bot-folder-mirror.ts`, `windows-path-executable.ts`, `native-process-spawn.ts`
- **Preload:** `repository-api.ts` (unused import)
- **Renderer:** `review-working-file.ts`, `pull-request-tab.ts`, `runtime-editor-tab-publish.ts` (broken import), `right-sidebar-panel-loaders.ts`, `right-sidebar-default-activity-items.ts`, `BranchPicker.tsx`, `use-task-folder-status.ts`, `task-folder-repo-source-control.tsx`, `open-uncommitted-entry.ts`, `RepositoryGithubAccountSection.tsx`, `RepositoryIdentitySearchRows.tsx`, `ProjectSettingsSubpageView.tsx`, `ProjectSettingsHub.tsx`
- **Tests and fixtures:** `windows-discovery-worker.test.ts` (it killed its own test runner on macOS), `activity-bar-arrangement.test.ts`, `right-sidebar-top-activity-bar.fixture.tsx`, `panel-content.test.tsx`, `project-runtime-folder-search.test.tsx`
- **Deleted:** `sync-subprocess-measurement.ts`, `web-git-remote-url-api.ts`, `RepositoryAccountSections.tsx`

## Dropped-line audit

Checked all 46 files in `(temporary file)`. Afterwards the typecheck reports 0 errors, and the `src/main/github` and `src/main/source-control` tests pass (45 files). Windows behaviour was compared by reading only.

### Lost and restored

- **Stored-token accounts missing from two caches.** After switching a project to another personal access token, Orca could briefly keep showing the previous account's pull request or repository lookup. Both caches now include the token account: `hosted-review-branch-cache.ts` with `hosted-review.ts`, and `github-api-repository-probe.ts`. gh logins were already covered.
- **Tests for the account used by SSH projects.** They went away with `accountCwdHint`. New `github-project-account.test.ts` covers a group's gh login and stored token; `hosted-review-branch-cache.test.ts` covers switching tokens.
- **`setPaneUsageListener`** was dropped in my `provider-account-services.ts` merge. It was already back at line 254 when I checked, and both callers pass it.

### The five you named

- **`ghAccountRateLimitScope`: superseded.** `gh-exec-file.ts` passes `account?.ref`, and `gh-rate-limit-scope.ts:26` uses that or the gh login. Limits are still tracked per account.
- **`accountCwdHint`: superseded.** `github-repository-identity.ts` puts the project's own account on every repo call, including SSH calls that have no folder. The cache gap above was the part that had been missed.
- **`invalidateGitAccountTokenForAuthFailure`: superseded** by `invalidateGitAccountOnAuthFailure` in `git-exec-file.ts`, `git-stream-stdout.ts` and `git-spawn.ts`. The spawn path now also catches failures after git has started; the fork caught only launch errors.
- **`gitAccountEnvForCommand`: superseded** by `resolveGitAccountForCommand` plus `withGitAccountEnv`.
- **`removeEmptyLeftoverFolder`: superseded** by `tryRemoveEmptyHostDirectory`, called from `assertUnregisteredCheckoutMarkerAbsent` in `worktree-removal-leftover.ts`. If the empty folder is in use, the message now says files remain and names the processes it finds, instead of "open in another program".

### Other superseded entries

- **Windows removal checks** (clean, no submodule changes, well-formed): `authorizeWindowsCheckout` and `worktree-removal-preflight.ts`, called from `windows-rename-first-removal.ts`.
- **Process launching, output capture and taskkill:** upstream's worker-thread system. Sync and timeout details still reach the spawn log through `native-process-spawn.ts`.
- **Windows git lookup:** `windows-git-binary-resolution.ts`.
- **`git.status` options:** `git-status-methods.ts`, including `branchLineTotalMergeBase` and the `status` tier.
- **Stash and move-changes runtime calls:** `orca-runtime-git.ts` and `git-move-changes-methods.ts`, loaded on first use.
- **Account resolvers from `github.ts`:** `project-github-account-install.ts`.
- **Diff read states:** the end of `loadDiff` in `file-diff.ts`.
- **Editor holds:** `git-path-mutation-editor-hold.ts`.
- **Sidebar cycling:** `right-sidebar-toggle-button.tsx` and `RightSidebarToggle.tsx`.
- **Remaining entries** are reformatted, or moved to the new hooks and translation calls.

### Deliberately gone

- The `history` section and its collapsed default (now the Git Graph tab).
- `RepositoryAccountSections`, `createWebGitRemoteUrlApi`, `measureSyncSubprocess` and the fork's Windows git binary cache.
- Remembering a starred answer for the whole session. Upstream rechecks after 10 minutes.
- The sidebar's inline left border. Upstream's shell layout draws the panel edge.
