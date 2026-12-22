# Merge report: build, CI, docs, updater releases, skills, e2e

State: no conflict markers in the slice. All 61 workflows parse and every reusable-workflow input exists. Every script path that fork files, `package.json` and `orca.yaml` reference exists. The only missing paths are in upstream's own workflows, which name old locations as fallbacks for building older tags.

Not run: any GitHub workflow, any packaging, any app build, any e2e spec.

## Fork features

| Feature                                                                    | After merge   | What upstream changed around it                                                                                                                                                                                                                                       |
| -------------------------------------------------------------------------- | ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `fork-stable-release.yml`                                                  | adapted       | `node-server-tests.yml` lost its `fast_runners` input, so passing it would have made the workflow invalid; removed. pnpm now comes from `./.github/actions/setup-pnpm`. Two new steps: publish `stable.yml` (Windows), stamp the minimum macOS into `latest-mac.yml`. |
| macOS signing and team check                                               | kept          | `APPLE_TEAM_ID` still overrides Stably's team.                                                                                                                                                                                                                        |
| Unsigned Windows installers                                                | kept          | Upstream now lists two publisher names (SignPath and Azure). The fork lists none and skips the signature check on updates.                                                                                                                                            |
| Updates from AVeryLostNomad/orca                                           | adapted       | Upstream split the updater feed into several files, each with a hardcoded `stablyai/orca`. All now read `releases/updater-release-repo-urls.ts`.                                                                                                                      |
| Agent-state rules from upstream's releases                                 | kept          |                                                                                                                                                                                                                                                                       |
| Skipping upstream's scheduled jobs                                         | extended      | Guards re-applied, and added to scheduled jobs that had none: node-server tests, server artifact, typecheck cache, branch cache sweep, Android dependency submission, and node-next's unit plan.                                                                      |
| No Blacksmith runners                                                      | superseded    | Upstream moved everything to GitHub-hosted runners (#51534, #64548).                                                                                                                                                                                                  |
| Changed-file gates use the nearest main                                    | kept          | Applies to `check-changed`, code quality, react-doctor and the flaky-test ratchet.                                                                                                                                                                                    |
| Template builds run every server lane                                      | kept          |                                                                                                                                                                                                                                                                       |
| `vscode-jsonrpc`, `vscode-uri` in the package                              | kept          | `undici` was added beside them.                                                                                                                                                                                                                                       |
| code-server installer, Unity package, LSP and Data Studio resources        | kept          |                                                                                                                                                                                                                                                                       |
| "Open With" file types, Linux `text/plain`                                 | kept          | Upstream replaced the fixed `StartupWMClass` with `syncDesktopName`; I took that.                                                                                                                                                                                     |
| Unity skill guide                                                          | adapted       | Moved to `src/cli/skills/guides` and `stubs` (#65095). Guides, manifest and embedded sources regenerated; both generators' checks pass.                                                                                                                               |
| `bottomBrowserTabs` in `orca.yaml`                                         | kept          |                                                                                                                                                                                                                                                                       |
| Longer Rosetta timeout, Windows xterm patch fixes                          | kept          |                                                                                                                                                                                                                                                                       |
| Fork e2e specs                                                             | adapted       | 15 fork-only specs re-homed; see below.                                                                                                                                                                                                                               |
| `hourly-mac-build`, `pullfrog`, `readme-downloads-badge`, `release-policy` | still deleted |                                                                                                                                                                                                                                                                       |
| `@pierre/diffs@1.3.5` patch                                                | gone          | Already removed from the tree when I reached it: upstream uses 1.7.3. Belongs to the diff slice.                                                                                                                                                                      |

## Upstream alternatives worth a look

- **`orca tab create --split`** (#35665, #38006, #44018, #47321). Same flag as the fork's. Upstream's opens beside the calling terminal, joins a browser pane already there, and works over SSH. The fork's opened beside the active pane and filled an empty one. The guide now describes upstream's. Recommendation: use upstream's.
- **"Open links as" (Auto / Split / Tab)**. Replaces the fork's "Open links in a split" switch. Auto matches the fork's default, and the old switch's value carries over. Docs updated. Recommendation: keep upstream's.
- **Bundled CLI runtime (Bun AOT)**. Upstream's release ships a compiled `orca-runtime`. The fork's release does not build it, and packaging skips it when it is not configured. Worth adding later if CLI startup time matters.
- **Separate Mac runner per architecture**. Upstream builds x64 on an Intel runner and arm64 on Apple silicon. The fork builds both on one arm64 runner and tests x64 through Rosetta.
- **Server-only Linux package** (`orca-server-artifact.yml`). The fork publishes none, so a headless Linux server has nothing to update to from the fork's releases.

## Upstream build and CI changes to know about

- Electron 43.8 → 45.6 (#43018). `clipboard` reads and writes now return promises; `readBuffer`, `writeBuffer` and `availableFormats` are gone.
- Node stays at 24. pnpm 12.14 → 12.18, Bun 1.4.4 → 1.5.0, Vitest 5.0 → 5.1, Vite 8.3 → 8.4.
- React Compiler is on for renderer and web builds (#39811). `ORCA_REACT_COMPILER=0` turns it off for bisecting.
- Packaging now needs a Rust toolchain: the terminal host is a required binary on every platform.
- Windows clients read `stable.yml`, not `latest.yml`.
- Update manifests carry the daemon protocol version, and the updater can hold back a release that would downgrade it.
- Many new ratchets (`pnpm check:ratchets`): timers, sync file access, blocking calls, compiler bailouts, whole-map selectors, path literals, vague names.
- "PR checks passed" now requires 17 jobs, including code quality, ratchets, cross-version wire, Windows package and dependency isolation. E2E is advisory.
- The test suite was cut hard (#46786), including most e2e specs.
- Upstream deleted `packaged-browser-e2e`, `terminal-ime-e2e`, `terminal-perf` and `wsl-orcad-e2e`. The fork's only change to them was the schedule guard.

## Judgement calls

- **`fork-stable-release.yml`, Windows manifest.** Merged clients read `stable.yml`; installed fork clients read `latest.yml`. The release now publishes both with the same contents. Without this, Windows auto-update would have stopped after the first merged release.
- **`windows-bridge-onehop/config.ts`.** Upstream shows a "finishing update" step on Windows while it changes signing certificates. Turned off: fork builds have no certificate. Its test was updated.
- **`wsl-hosts-policy-live-update.ts`.** This remote kill switch now comes from upstream's releases, as agent-state rules do. Consequence: upstream can switch WSL host behaviour in fork builds.
- **Emergency minimum version and Bun rollout policy** stay on the fork's repo, so upstream cannot force a fork update.
- **`electron-builder.config.cjs`, Linux `text/plain`.** Upstream warns that claiming document types can make Orca the default opener (#33916). Kept, because it is a fork feature.
- **`pr-e2e-source-routing.mjs`.** Took upstream's routes; the fork's edits pointed at deleted specs.
- **`pr-package-test-paths.mjs`.** Dropped 10 deleted tests, kept the 7 code-server ones.
- **`main-chunk-classification-rules.ts`.** Removed the star-nag entry.
- **Tests changed to fork behaviour:** `windows-package-architecture`, `freeze-windows-legacy-manifests`, and updater tests that named upstream's repo.

### E2E specs

- Restored two helpers upstream deleted: `renderer-console-forwarding.ts` and `terminal-inline-image-proof.ts`.
- Two upstream specs that read `editorDrafts` now read the fork's working documents (`golden-multi-window`, `paired-server-upgrade-handover`), as does one shared probe.
- `editor-live-diff` now restores only clipboard text, not every format.
- No fork-only spec was dropped, and none is known to be unable to run. Their selectors are unchecked against the merged UI.
- Fork edits to specs upstream deleted went with those specs, including `project-group-manual-sort`, `combined-diff-scroll-restore`, `large-diff-freeze-repro` and the CSV specs.

### Baselines

- Re-added 62 localization entries and the fork's entries in the focus-setting and layout-writer baselines. I did not re-count them.
- The flaky-test, main-layout, workspace-record and reliability files needed nothing from the fork.

## Given up from upstream

- Windows signature checks on updates, and the SignPath-to-Azure move.
- Upstream's scheduled CI, now including the daily server requalification that used to run on the fork.

## Needs attention

1. **Saved editor themes will be lost.** Upstream added settings with the fork's exact names, `editorThemeLight` and `editorThemeDark`, that accept only `dark`, `light` or `plugin:…`. `normalizePluginThemeSettings` resets any other value to null, so a saved `dracula` is wiped. `default-global-settings.ts` also sets both keys twice. The settings owner must merge the two value sets or rename one. This is the cause of the only two type errors left in my paths (`editor-git-hunk-peek`, `pierre-editor-theme-parity`).
2. **10 updater test files fail to load** or fail because `src/shared/workspace-session/workspace-session-schema.ts` still has conflict markers. Rerun `src/main/updater` once it is resolved.
3. **Lockfile is out of date** with `package.json`; `pnpm install --frozen-lockfile` fails until it is regenerated.
4. **First main-process build** may fail upstream's chunk guards, because LSP, code-server, Data Studio and Unity are new modules to them. Build before pushing to `stable`; a push cuts a release.
5. **Ratchets:** run `pnpm check:ratchets` after all slices land. 21 baseline entries already point at missing files, and new fork code has not been measured.
6. **`docs/.../file-explorer.mdx`** describes compact folders, but the fork's tree sets `flattenEmptyDirectories: false`. Confirm with the explorer slice.
7. **Shiki stub kept** in the build config: the Diff slice is moving the fork's diff views to the `highlights` backend. If that changes, the stub must go.

Small edits outside the slice: the WSL policy file, `windows-bridge-onehop`, upstream updater files and tests, `main-chunk-classification-rules.ts`, four workflows not in the slice list, three upstream e2e files. I also built the gitignored `src/packages/process-host/dist` so Vitest could start.
