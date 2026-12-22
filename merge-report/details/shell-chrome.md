# Slice shell-chrome

State: 0 markers in the slice. `sem` on all slice paths reports only editor-slice test errors. oxlint and oxfmt are clean on the files I touched, except style-guide findings listed below. Targeted vitest on slice dirs: about 1,480 tests, all passing except the 4 listed under Needs attention. The app has not been run.

## Fork features

| Feature                                                                               | After merge                                                                                                                             | What upstream changed around it                                            |
| ------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Left/right drawer sidebars, hover reveal, sidebar shortcut toggle-back                | Kept (`app-shell/sidebar-drawer.ts`, `ui-slice-left-sidebar-actions.ts`)                                                                | New app rail, `AppShellLeftColumn`, `RightSidebarBoundary`, lazy hosts     |
| Bottom browser drawer, status-bar buttons, project/global tabs setting                | Kept, mounted in `AppWorkspaceShell` and `StatusBarSurface`                                                                             | Status bar split into `StatusBarUsageArea` + lazy menus                    |
| Floating notes                                                                        | Kept as a chip and pane on upstream's per-group strips                                                                                  | #57500 replaced the floating titlebar strip                                |
| Settings as a modal over the app                                                      | Kept (`settingsOpen`). Escape, outside click and Close all go through upstream's unsaved-changes guard, which the fork's modal had lost | Upstream still uses `activeView: 'settings'`; every consumer was converted |
| Top-level Editor settings section with live preview                                   | Kept. Body is upstream's editor page plus themes, language servers, Unity                                                               | Upstream moved editor settings to a General sub-page                       |
| Command Bar settings section                                                          | Kept as its own page                                                                                                                    | Settings sidebar now groups sections into pages                            |
| VS Code app themes (bundled + local editors)                                          | Kept, now groups inside upstream's Light/Dark theme pickers                                                                             | Plugin app themes, Match terminal                                          |
| VS Code editor themes                                                                 | Kept in the Editor section only                                                                                                         | Upstream added its own editor theme rows in Appearance                     |
| Terminal follows app theme toggle                                                     | Kept                                                                                                                                    | Terminal theme pane rebuilt                                                |
| Usage bars follow the focused pane's account + pane details popover                   | Kept (`focusedPaneUsage` in controller, `StatusBarUsageMenuPanel`)                                                                      | Usage row rewritten; agent statuses became a map class                     |
| OMP / Claude statusline usage by pane                                                 | Kept (`agent-hooks/server/server-pane-usage.ts`)                                                                                        | Hook server class chain split                                              |
| Dev-server toolbar and count, ports attributed by terminal lineage, scan while hidden | Kept (`WorktreePortsToolbar`, `workspace-port-scan-interval.ts`)                                                                        | Port scanner and header strip restructured                                 |
| New-tab menu toggles (VS Code, Data Studio) and search entries                        | Kept                                                                                                                                    | General pane regrouped                                                     |
| Subagent Task Complete notification                                                   | Kept beside upstream's Agent needs input                                                                                                | Notifications pane regrouped                                               |
| Star nag removal                                                                      | Kept removed; `StarNagCardBody.tsx` deleted                                                                                             | Upstream extended it                                                       |
| Open-with files, package.json quick commands, per-project account pins                | Kept                                                                                                                                    | Moved owners                                                               |
| Profile name in the bottom bar + switch animation                                     | Not on `stable`: only the profile store slice exists there, no UI. Nothing to merge                                                     | -                                                                          |

## Upstream alternatives worth a look

- App rail (#58143): its own auto-hide and peek, off by default. Overlaps the fork's drawers.
- "Match terminal" app theme replaces the fork's sidebar match-terminal mode.
- Plugin app/editor themes from the catalog now share the picker with VS Code themes.
- Upstream's editor font size, weight, line height and ligatures replaced the fork's font-size setting.
- `openLinksInAppPlacement` (#64461) replaced `openLinksInAppBesideSource`; a saved `true` migrates to split. Default is `auto` (tabs-commands decision).
- Toaster and modal overlay attributes replaced the fork's `BodyOverlayFlag`.

## Judgement calls

- `settings/general/GeneralPane.tsx`: upstream opens an editor sub-page; I link to the fork's Editor section. Old `general-editor-*` deep links redirect there (`settings-navigation-foundations.ts`). Auto save moved with it. Risk: low.
- `settings/EditorColorThemeSetting.tsx`: editor theme rows live only in Editor, not also in Appearance, to avoid duplicates.
- `lib/app-theme/app-theme-controller.ts` `selectedAppThemeId`: a plugin or Match terminal slot outranks a VS Code app theme; picking a VS Code theme clears the slot. `use-app-theme-paint.ts` re-applies VS Code tokens after clearing plugin ones. Needs a visual check.
- `shared/plugins/appearance/plugin-theme-settings.ts`: `editorThemeLight/Dark` are one id space (`string | null`); null follows the app, unset is Light+/Dark+.
- `store/slices/ui/ui-slice-task-actions.ts` `setActiveView` now also closes Settings, matching upstream, where changing view leaves Settings. Browser reveals and bot/chat open cancellation also check `settingsOpen`.
- `wsl-move-*`: removed upstream's "leave Settings before reload" hook; a modal is never the saved view.
- `bots/bot-soul-description.ts`: rewritten for the fork's document-saved event; removed `editor-saved-event-view.ts`.
- `sidebar-drawer.ts`: the left drawer cannot peek on rail pages, where upstream makes the list inert.
- Tooltip delay: upstream's 600 ms, was 400.

## Given up from upstream

- Settings as a full page, and Settings entries in view history.
- General's editor sub-page and Appearance's editor theme rows (moved, not lost).
- Two floating-trigger tests about Settings hiding the trigger; the modal covers it.

Given up from the fork:

- Editor font size range 8-32 is now 10-24.
- Floating new-tab menu "markdown first" order (gone upstream).
- Notes panel spec and two runtime-catalog test files; upstream deleted their harness or original.

## Needs attention

- **Connector sign-in from Settings (fixed, see E2E follow-ups):** a Linear/Discord setup dialog that lives in Settings closes with it. The sign-in itself keeps running, and the setup picks it up when reopened. If the user keeps unsaved changes, the page does not open and the setup shows its generic "failed" message.
- `sidebar/index.tsx` should be checked for terminal-tinted sidebar users; `leftSidebarAppearanceMode: match-terminal` relies on upstream's migration.
- Failing tests, none in code I changed:
  - `secondary-window-shortcut-routing.test.ts` (3): presses Ctrl chords; likely fails on macOS only. Not rerun in the follow-up. [INFERENCE]
  - `ItemAutomationChip.test.tsx` (1): focus return; component and popover equal upstream. Installed packages may predate upstream's lockfile. [INFERENCE]
- New i18n keys with English fallbacks only: `settings.editor.groups.appearance`, `settings.editor.groups.languageServers`, `settings.appearance.vscodeThemes.bundled`, `settings.appearance.vscodeThemes.local`, `keybindings.title.{terminalTogglePopup,editorAskAgentAboutSelection,fileExplorerPaste,bottomBrowserToggle}`.
- Design-system lint: `SettingsModal.tsx` (DialogContent spacing/motion overrides) and `WorktreePortsToolbar.tsx` (raw emerald, label styles) break upstream's new rules.
- To check in the app: theme switching between VS Code, plugin and built-in; Settings Escape/outside click with unsaved prompts; drawers with the rail on; usage popover on an OMP pane.

## E2E follow-ups

- `layout/rail-page-workbench.spec.ts:704` and `:737` (was 727) pass in the hidden app. Spec updates: clicks on the rail land on the Settings backdrop, which must ask before discarding a draft; the floating panel holds the notes tab, so a terminal comes from its New tab menu.
- App fix: any reveal of the floating panel now closes Settings through the unsaved-changes guard (`floating-workspace-panel-reveal.ts`). This also fixes "Edit file in Orca" under Shortcuts, which had the same problem.
- App fix: connector pages opened in an Orca browser close Settings first, through the guard; keeping unsaved changes opens nothing (`connector-page-browser-open.ts`, with a new test).
- Render-path translate ratchet: 0 calls left. 38 fork files moved to `useTranslate()`, mostly by the repo's codemod, so they follow a language switch.
- `use-terminal-pane-foundation.ts`: the extra bailout was fork code (`onProcessFailed` ref written during render); now written in a layout effect. Also fixed one in `RepositoryGithubAccountSection.tsx`.
- React Compiler ratchet still fails on fork files in other slices (pierre-diff, file explorer, source control, unity, code-server, editor). I left those and did not add baseline entries.

Edits outside the slice: agent-hooks `server-pane-usage.ts` (new), `settings-set-handler.ts` (back to upstream), WSL move files, `startup-session-stores.ts`, `use-app-startup-actions.ts`, `AppShellLeftColumn.tsx`, `RightSidebarToggle.tsx`, `AppWorkspaceShellLazyHosts.tsx`, root surfaces, `components/app-rail/*`, `components/bots/*`, plugin view/action files, `LanguagePackDiscoveryController.tsx`, `use-perf-notices.ts`, `OnboardingFlow.tsx`, `keybinding-title-copy.ts`, `TabGroupPanel.tsx`, `TabGroupHeaderStrip.tsx`, `store/types.ts`, `lib/app-theme`, `lib/bot-link-open.ts`, `lib/connector-page-browser-open.ts`, `lib/shared-bot-pending-open.ts`, `lib/agent-session/open/*`, `http-link-browser-placement.ts`, `wsl-moved-chat-activation.ts`.

## Dropped-line audit

Covers `shell-chrome.txt` (33 files), `build-ci-docs.txt` (16) and `integrations.txt` (1). Checked by reading the code and running the touched folders' tests; nothing was run in the app.

### Lost and restored

- **Files opened with Orca while a session is restoring.** The merged renderer starts listening only after the restore, but main pushed as soon as the page had loaded, so those files vanished. `publishOpenWithFiles` now queues them until the listener is ready. Test: `open-with-files-delivery.test.ts`.
- **Listener readiness reset (upstream code, `main-window-controller.ts`).** It reset on page load finished, so a renderer that was ready earlier would never be sent another file. It now resets when a window is created and when a navigation starts. This also covers Markdown/CSV files. No test covers the reset itself.
- **Loopback links from a remote host: `*.localhost` and all of `127.x.x.x`.** Only `localhost`, `127.0.0.1`, `0.0.0.0` and `::1` still counted. `isRemoteLoopbackHttpLink` now uses `isLoopbackBrowserUrl`; the fork's unused parser and `isLoopbackHttpUrl` are gone. Test: `http-link-localhost-route.test.ts`.
- **Docs.** The loopback paragraphs in `browser/overview.mdx` and `terminal.mdx` described the fork's old routing; they now describe port forwarding.

### Deliberately gone

- **Remote loopback links always opening in Orca, then falling back to this device's browser.** Upstream forwards the port, and never opens this device's `localhost`. If it cannot forward, the link opens in Orca or shows an error. Shift-click in Markdown follows the same path. (Also in the tabs report.)
- **`@pierre/diffs` 1.3.5 and its `documentKey` patch.** The diff slice found 1.7.3 does not need it.
- **File-explorer routes in `pr-e2e-source-routing.mjs`.** They pointed at deleted specs (build report).
- **"Open links in a split".** Replaced by "Open links as"; the saved value carries over.
- **App Theme row, overlay dim and appearance-search changes.** Already listed above.
- **11 boot-bundle strings.** They are not in the regenerated catalog; its check passes.

### Still there, in a new place

- `isNotesPaneActive` / `activateNotesTab`: `TabGroupHeaderStrip.tsx:257`, `TabGroupPanel.tsx:317`, `floating-workspace-surface-model.ts:79`; a missing notes tab is recreated in `use-floating-terminal-panel-controller.ts`.
- `followAppThemeTitle`: `TerminalThemeSections.tsx:183`.
- `leftDrawerShown`: `AppShellLeftColumn.tsx:54`.
- `sanitizeAppearanceSettings`: `settings-set-handler.ts` for terminal fields; `editor-typography.ts:72` clamps the editor font size on read.
- Titlebar drawer toggles, terminal-lineage port owners, settings equality on refetch and the Merge Workspace dialog are all wired.
- CI schedule guards: `e2e.yml:98` (the other jobs need `build`) and `performance-contracts.yml:29`.
- The fork's other docs text is present; the audit flagged those `.mdx` files by mistake.
- The `unity` skill is in the manifest with a new digest, because its guide was rewritten.
