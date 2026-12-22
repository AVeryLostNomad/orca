# Main process and terminal slice

No conflict markers remain in the slice.

**Type check:** 0 errors across the whole tree (the typecheck).

**Tests:** targeted unit tests only, no full suite.

- The terminal tests that editor-slice conflicts had blocked now load and pass: 36 files, 149 tests, including the image restore tests against the installed addon.
- 4 tests still fail on this Mac, and fail the same way on an unmodified copy of upstream:
  - 3 in `src/main/startup/pty-startup` stop with a socket "permission denied". They use a socket folder that did not exist when I looked, which is probably the cause.
  - 1 is in `windows-codex-restart-refusal.test.ts`. I did not find its cause.

**In the hidden test app (macOS):** all 4 inline image restore tests pass: hiding and showing a pane, images painted while hidden, reloading the window, and a dozen images in scrollback. The Pi restart test fails; see "Needs attention". Nothing was tried on Windows or Linux.

## E2E follow-ups

| Item                                   | Result                                   | What was wrong                                                                                                                                                                                           |
| -------------------------------------- | ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Inline image pixel proof               | Fixed in the test; the app was right     | Screenshots came out in this Mac's wide-gamut display colours, so pure green read as (117, 251, 76). The spec now starts the app with `--force-color-profile=srgb`. The pixel check itself is unchanged. |
| Pi chat keeps running across a restart | Not a merge regression; still fails here | See "Needs attention".                                                                                                                                                                                   |
| Five ratchet checks                    | All pass                                 | Details below.                                                                                                                                                                                           |

Ratchet changes:

- **Fixed in code:**
  - Zod schemas in `omp-stats-reader.ts`, `pane-usage-body.ts` and `execution-host-schema.ts` are now built on first use.
  - The two Codex launch paths share one setup step.
  - The bottom browser's `orca.yaml` check now stops while the window is hidden. It has no test and was not tried in the app.
- **Added to baselines, each with a reason:** 23 files for synchronous file calls, 45 for blocking helpers and 3 for timers. These are almost all fork features: VS Code, Data Studio, language servers, Unity, project accounts, prototypes and stash. None of the 23 makes more synchronous file calls than it did on `stable`.

## Fork features

| Feature                                                        | After merge                           | What upstream changed around it                                                                                                                                                                                         |
| -------------------------------------------------------------- | ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| OMP/Pi status, "subagent finished" notifications               | Kept                                  | Status handling was split up. The finish stamp now lives in `pi-row-restatement.ts` and delivery in the new notification service.                                                                                       |
| Per-pane account usage                                         | Kept                                  | Account state is now streamed. `paneUsage` was added to that stream for desktop, orcad and the backend core.                                                                                                            |
| Project-pinned Codex/Claude accounts                           | Adapted                               | Launch preparation is async upstream. Not wired in orcad (the fork did not either) or in the internal `ORCA_DESKTOP_CORE_OWNER=backend` mode.                                                                           |
| Inline images saved long-term                                  | Kept                                  | Upstream deleted the two files that held the restore code. It now lives in `pane-capability-replies.ts` and `pane-pty-binding.ts`. Images are also written into the snapshots used by upstream's idle-terminal suspend. |
| code-server memory row                                         | Kept                                  | Upstream rewrote how processes are claimed. The editor row uses the new method and has a new test.                                                                                                                      |
| ConPTY startup answer (DA1)                                    | Replaced by upstream's                | Upstream has its own answer with the same effect.                                                                                                                                                                       |
| Windows performance changes                                    | Partly                                | Hard-stall and slow-spawn tracing kept. Two pieces were superseded; see "Upstream alternatives".                                                                                                                        |
| Git Bash launcher                                              | Kept                                  | Runs beside upstream's new WSL exec guard.                                                                                                                                                                              |
| Cmd+arrow in Kitty TUIs                                        | Kept                                  | No notable change.                                                                                                                                                                                                      |
| Hard-wrapped links                                             | Kept, merged                          | Upstream added table-cell rules. Both rule sets apply.                                                                                                                                                                  |
| Copying files to and from the clipboard                        | Kept                                  | Linux `x-special/gnome-copied-files` reading was added back.                                                                                                                                                            |
| Terminal follows the app theme                                 | Kept, and wired into live panes again | Upstream added forced-colours support. See "Judgement calls".                                                                                                                                                           |
| Group-wide workspaces                                          | Adapted                               | Upstream replaced the selector. The group folder is now added to its candidate list.                                                                                                                                    |
| Tab close that survives a missed kill on Windows (`retireTab`) | Replaced by upstream's                | A tab you close in a local or SSH workspace now goes to main as a `closeTabs` layout command, which main saves before anything else. The fork's extra call was removed; see "Judgement calls".                          |
| Open With / File menu                                          | Kept                                  | Documents take upstream's path; other files take the fork's.                                                                                                                                                            |
| Popup and quick-command failure state                          | Kept                                  | `exitCode` was added back to the pane exit data.                                                                                                                                                                        |
| VS Code, Data Studio and LSP shutdown on quit                  | Kept                                  | They run as named steps in upstream's new quit sequence.                                                                                                                                                                |
| VS Code and Data Studio tabs saved per workspace               | Kept                                  | Upstream added a new list of saved fields, `window-session-written-fields.ts`. The four fork fields were added.                                                                                                         |
| Star nag removal                                               | Kept                                  | No references left in `src` code. Text remains in locale JSON, `direct-link-open-baseline.txt`, `ci-shard-timings.json` and `orcad-aot.order`.                                                                          |

## Upstream alternatives worth a look

| Area                                       | Upstream's version                                                   | Fork's version                                                    | Recommendation                                                                                                         |
| ------------------------------------------ | -------------------------------------------------------------------- | ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| ConPTY DA1                                 | Answers on its own. Drops the query even if writing the reply fails. | Same effect                                                       | Use upstream's (done)                                                                                                  |
| Finding commands on PATH                   | Never searches the working directory                                 | Had a `searchCwd` option, an extension list and per-folder timing | Use upstream's (done). The only user, `windows-host-git-binary.ts`, was removed by the source-control slice.           |
| Timing synchronous child processes         | `main-sync-calls.ts` tracks blocking disk calls                      | `sync-subprocess-measurement.ts` timed synchronous git runs       | Keep both. The fork's trace still records whether a slow spawn was synchronous or timed out; see "Dropped-line audit". |
| Codex image previews (#44920)              | Handles Codex CLI previews and image environment variables           | Saves and restores images from any program                        | Keep both (done)                                                                                                       |
| Restart on an exited pane (#70942, #70905) | Restart button on exited panes                                       | No equivalent                                                     | Use upstream's (done)                                                                                                  |
| Memory "unavailable" state (#56546)        | Shows when a reading is missing                                      | Fork adds the editor row                                          | Keep both (done)                                                                                                       |
| Terminal colours in snapshots (#58726)     | Snapshots carry colour state                                         | Snapshots carry images                                            | Keep both (done)                                                                                                       |

## Judgement calls

| Where                                                                                         | Choice                                                                                                                     | Why                                                                                                                                                                                                 | Risk                                                                                          |
| --------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `src/renderer/src/lib/terminal/appearance/terminal-theme.ts:136`                              | Live panes use the app theme's terminal colours when `terminalFollowsAppTheme` is on. OS forced colours win.               | `stable` had the setting, but an earlier merge had lost the live-pane wiring (added in 43273975270).                                                                                                | The setting is on by default, so terminal colours will visibly change with some app themes.   |
| `src/main/remote-policies/release-asset-policy-live-update.ts:57`                             | Policy files download from `stablyai/orca`, not your fork                                                                  | The fork already does this for agent state rules; I assumed your fork does not publish these files either.                                                                                          | Upstream can change these policies for your builds.                                           |
| `src/main/runtime/bun-aot-rollout-policy-live-update.ts:23` and `bun-aot-runtime-download.ts` | Left pointing at your fork                                                                                                 | Upstream's rollout policy could tell your build to fetch a runtime your fork does not publish.                                                                                                      | If your fork lacks the files, the downloads fail. I did not check how each caller falls back. |
| `src/shared/terminal/links/hard-wrapped-terminal-http-links.ts`                               | Text to the right below the first row starts a new row (upstream). An unclosed `(` or `<` means the link continues (fork). | Keeps both sets of tests passing                                                                                                                                                                    | An unusual table layout could still join or split a link wrongly.                             |
| `src/main/runtime/workspaces/catalog/workspace-selector-candidates.ts:51`                     | The group folder is added as a candidate in upstream's selector                                                            | Avoids keeping a second selector                                                                                                                                                                    | Low                                                                                           |
| `src/renderer/src/store/terminals/retirement/terminal-tab-close-providers.ts`                 | Removed the fork's `retireTab` call, its IPC handler and `retireDesktopTerminalTab`                                        | Upstream already saves the close first. The fork's call also ran when closing one unbound pane of a split, where it would have closed the whole tab, and it recorded cleanup closes as user closes. | Closing a tab and restarting has not been tried on Windows.                                   |
| `src/main/menu/app-menu-shortcut-hint.ts:53`                                                  | macOS menus show only the first shortcut (fork)                                                                            | Fork behaviour                                                                                                                                                                                      | Low                                                                                           |
| `src/main/startup/quit/main-process-quit.ts:179`                                              | Editor servers stop as separate named steps                                                                                | Fits upstream's quit sequence                                                                                                                                                                       | Quit was not tried in a running app.                                                          |

**Fixed along the way:** five files imported `isPathInsideOrEqual` from the CLI installer instead of the shared path module. The installer's version does not normalize Windows and WSL paths the same way. All five now use the shared one:

- `filesystem-allowed-roots.ts`
- `folder-scope-migration.ts`
- `folder-workspace-path-status.ts`
- `prototype-location.ts`
- `prototype-promotion.ts`

## Given up from upstream

- The star nag and its telemetry event.
- Multiple shortcuts shown per item in macOS menus.

I found no upstream fix in this slice that was lost by keeping a fork version.

**Given up from the fork:** the `read_terminal_scrollback_sync` slow-operation trace, because upstream deleted that call.

## Needs attention

1. **Pi chats across a restart (macOS):** `golden-pi-keepalive-restart.spec.ts` fails the same way on unmodified upstream.
   - On macOS, the background process that keeps a chat alive only accepts chats when it runs from the packaged "Orca Agents" app. The test build is unpackaged, so the log says `chat launches direct: daemon may not relay in this folder` and the chat ends when the app quits.
   - The fork has no changes in that code, so a packaged build should behave as upstream's does. **I have not tried one:** start a Pi chat, quit mid-reply, and reopen.
2. **Regenerate** `src/shared/rpc-contract/rpc-params-catalog.generated.ts`. It was merged by hand.
3. **Try on Windows:** first prompt in a new terminal, Git Bash, and closing a tab then restarting.
4. **Try in the app:** quit with a VS Code tab open, terminal colours under a custom app theme, and an inline image after a full quit and reopen.
5. **Settings preview:** `TerminalSettingsPreview.tsx` still ignores the app theme, as it did in `stable`, so it can differ from live panes.

## Dropped-line audit

I checked all 39 files on the list, then ran three wider checks on the merged tree: fork listeners and setters that nothing calls any more, fork names that now appear only once, and files where every fork change had disappeared. In those wider lists I followed up the main-process, preload and terminal entries only.

**Lost and restored**

| Behaviour                                                           | What had happened                                                                                                                                                                      | Now                                                                                                                                             |
| ------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Slow-spawn trace says whether the call was synchronous or timed out | My mistake earlier in this merge: I removed the two fields as unused, but `setSpawnObserver` in `main-process-preflight.ts` still passes them. The type checker accepts that silently. | Restored in `main-thread-churn-probe.ts`, `spawn-block-observer.ts` and `main-thread-stall-monitor.ts`, with a new test.                        |
| Mobile emulator commands in a project group's Group Wide workspace  | Upstream's lookup reads only saved folders, and Group Wide workspaces are not saved, so they failed with `selector_not_found`.                                                         | `resolveEmulatorWorkspaceId` in `session-graph-authority.ts` includes them again. It has no test of its own and was not tried with an emulator. |

**Checked and present in another shape**

- **Pane usage:** the OMP and Claude posts (`server-pane-usage.ts`), both listeners (`provider-account-services.ts:252` and `:254`), and the published state (`rate-limit-service.ts`) are all connected. `receivePaneUsagePost` is now `receiveUsagePost`, called from `server-lifecycle.ts:125`.
- **GitHub account pins:** tokens are still warmed when a pin changes (`project-group-handlers.ts`, `project-group-account-pin-handlers.ts`, `repo-update-handler.ts`). The account resolvers are now installed by `project-github-account-install.ts`.
- **VS Code and Data Studio webviews:** the partition allowlist and hardening are now in `embedded-workbench-partitions.ts`.
- **Group Wide workspaces:** terminal start folders, terminal lists, terminal stop and chats still find them, through shared lookups.
- **Everything else on the list:** memory row, quit steps, Codex and Claude pins, file menu and Open With, clipboard, link destinations, folder listing access, Windows PATH report and subagent notifications.

**Gone on purpose**

- Covered in the sections above: the fork's `retireTab`, its ConPTY answer, its PATH search options and the `read_terminal_scrollback_sync` trace.
- `resolvePreviewTerminalTheme` and the `followsAppTheme` result field. Nothing used either one.
- The `openLinksInAppBesideSource` telemetry name. The setting became a choice in upstream's "Open links as", and the saved value is migrated.
- The fork's own `tab create --split` plumbing. Upstream has the same option; see the tabs and commands report.

After the restores, the typecheck shows 0 errors and the 55 tests beside the changed code pass.

### Edits outside the slice

- **`src/main`**
  - `backend/core-runtime-activation.ts`, `core-desktop/desktop-core-deferred-maintenance.ts`
  - `ipc/filesystem/access/filesystem-allowed-roots.ts`
  - `memory/electron-app-metrics.ts`, `memory/app-memory-buckets.ts`, `menu/app-menu-shortcut-hint.ts`
  - `persistence/window-session-written-fields.ts`, `persistence/restoring-sessions/folder-scope-migration.ts`
  - `project-groups/folder-workspace-path-status.ts`, `prototypes/prototype-location.ts`, `prototypes/prototype-promotion.ts`
  - `remote-policies/release-asset-policy-live-update.ts`
  - `runtime/workspaces/workspace-selectors.ts`, `runtime/workspaces/catalog/workspace-selector-candidates.ts`
  - `startup/main-window/main-window-actions.ts`, `startup/runtime-startup/launch-serve-mode.ts`
  - `pi-row-restatement.ts`, `runtime-home-service-types.ts`, `headless-emulator-snapshot.ts`
- **`src/shared`:** `notifications/notification-source-gate.ts`, `hard-wrapped-terminal-http-links.test.ts`
- **`src/renderer/src`**
  - `AgentDefaultSurfacePreviews.tsx` (preview now follows the app theme), `PlainSshTerminalView.tsx`, `SpaceWindowStatePublisher.tsx`
  - `lib/open-popup-terminal.test.ts`
  - In `components/terminal-pane`: the appearance files, `pane-process-exit.ts`, `pane-pty-exit.ts`, `pane-capability-replies.ts`, `pane-pty-binding.ts`, `use-terminal-pane-projection.ts`
