# Progress

## Current milestone
v0.1 Marketplace release: FV-01 preview and FV-03 graph (scope in REQUIREMENTS.md, "Release v0.1").

| ID | Capability | Status |
|---|---|---|
| FV-01 | Feature preview | Implemented; two review findings open |
| FV-02 | Project explorer | Deferred past v0.1 |
| FV-03 | Aggregated graph | Implemented; three review findings open |
| FV-04 | Step definition discovery | Deferred past v0.1 |

## Layout
- `src/core/`: pure parsing adapter, paths, trie, filters, visibility, preview HTML, scope rules. No VS Code imports.
- `src/shared/protocol.ts`: webview messages and their validators.
- `src/vscode/`: panels, file discovery, CSP shell. `src/webview/`: browser scripts. `media/`: stylesheets.
- Paths come from Gherkin pickles: [docs/adr/0001](docs/adr/0001-paths-from-gherkin-pickles.md).

## Evidence (2026-12-03)
- `npm run typecheck`: clean.
- `npm test`: 46 unit tests pass (parser mapping, backgrounds, step types, outlines, tables/doc strings, shared prefixes, branching, path ends, provenance, cross-file merge, tag filter, malformed files, scope resolution incl. nested multi-root, expansion, HTML escaping, message validation).
- `npm run test:integration`: 3 tests pass in VS Code (commands, preview render + unsaved edits, graph file/folder scope, skipped file, tag filter, invalid messages ignored). Webviews post `ready` only after their bundled script loads, so these also show the scripts run under the CSP.
- `vsce package` builds an 11-file, 200 KB .vsix.
- `npm run test:visual` (installed VS Code, isolated profile) screenshots checked by eye on 2026-12-03: editor title buttons, preview, graph in file and folder scope, skipped-file warning. Fixed from it: graph shrank to an unreadable size in narrow panels; path-end borders were too faint.
- Second visual pass (same day) after the redesign: left-to-right graph at 100% with Start at the left, outline preview as one filled-in scenario per row with values marked, example rows in the graph details as readable scenarios. Styling follows shadcn/ui patterns on VS Code theme variables (`media/base.css`).
- Third visual pass (same day), all with screenshots checked by eye:
  - `FV_MODE=interact`: wheel scrolls, Shift+wheel scrolls sideways, Ctrl+wheel zooms; keyboard in preview (j j Enter opens line 5) and graph (→ → Enter opens line 6), both checked through the VS Code API. Fixed: Ctrl+wheel zoomed ~35% per notch (now ~10%); clicking the graph did not give it keyboard focus.
  - Light Modern and High Contrast themes: preview and graph readable, contrast borders used.
  - `FV_MODE=large` (400 files, 2,800 paths, 1,291 steps): workspace graph 0.6–1.7 s, rebuild after an edit 0.6 s, preview 0.3 s; 246 steps shown with the rest hidden. Fixed: Start was off-screen in tall graphs.
- 2026-12-04: preview now follows the active `.feature` editor like Markdown preview (REQUIREMENTS: "works like Markdown preview"), with Toggle Preview Locking and Open Locked Preview to the Side. Typecheck clean, 46 unit tests, 4 integration tests pass (new: follows the editor, reuses one preview, locked preview stays).
- 2026-12-04: preview and graph linked both ways (owner chose "two linked panels" over merging). Pure mapping in `src/core/link.ts`; messages validated, node ids checked against the last graph. 51 unit tests and 5 integration tests pass; `FV_MODE=link` screenshots checked by eye (step outlined in the preview; outline path highlighted and kept in view in a narrow graph).
- 2026-12-04: Open Preview to the Side opens the graph in a group below the preview (owner's choice); the graph button left the editor title bar (still in the Command Palette and Explorer menu). 6 integration tests pass; layout checked in a screenshot.
- 2026-12-04: graph details moved below the graph at every width, sections and example rows in columns; checked in a screenshot. Visual screenshots now capture only the test window and only while it is in front (a full-screen capture had caught another window).
- Simulated input only goes to the test window (checked inside each PowerShell call).

## Open review findings (2026-12-04)
- Preview: background titles are passed to `cardHeader` as HTML without escaping (`src/core/previewHtml.ts:79`). A valid background name with `<strong>` becomes markup instead of source text. Escape the title, as for ordinary scenarios. CSP remains present; script execution was not demonstrated.
- Preview: a single unnamed, untagged Examples group loses its description in both tabs (`src/core/previewHtml.ts:138`, `:248`). Include descriptions when deciding whether to show a group, and render them in the Template tab.
- Graph: example-row details discard data tables and doc strings (`src/core/graph.ts:158`). The concrete paths retain the filled arguments, but the row summaries and their renderer keep only step type and text. Preserve and render the arguments in the example details.
- Graph: step identity includes the template flag (`src/core/graph.ts:82`). A literal scenario step and an outline step with the same effective type, exact text and argument become two nodes. This conflicts with the approved step identity. Keep template metadata separate from identity and retain path kinds.
- Graph: disk changes outside the open workspace do not refresh a file/folder graph (`src/vscode/graphPanel.ts:136`). A folder graph reads an external sibling initially, stays stale after a disk change, then sees the change after a manual filter rebuild. Watch the actual scope, including external paths.

Current verification: `npm run compile` passes; all 51 unit tests and all 6 standard integration tests pass in VS Code 1.149.0. Four focused requirements checks reproduce the first four defects; an additional VS Code integration test reproduces the external-folder refresh defect. Reproduction files are local and ignored under `.vscode-test/review-checks.ts` and `.vscode-test/review-integration.cjs`; the standard test suite is unchanged. No fresh visual/theme check was done. No test blocker remains: VS Code starts when the integration tests run outside the command sandbox.

## Remaining for v0.1
- [ ] 128×128 `media/icon.png` and `"icon"` in package.json; README screenshots.
- [ ] Bump version to 0.1.0 and date the CHANGELOG entry.
- [ ] Install the .vsix in a clean VS Code profile.
- [ ] Owner: create the Marketplace publisher and Open VSX namespace, then run `vsce publish` and `ovsx publish`.

## Next action
Fix the five confirmed review findings and add regression tests. Then repeat the automated checks and the owner's manual check before icon, screenshots and publishing.

## Known limitations
- The graph re-reads and re-parses changed files only, but rebuilds the whole trie on every change in scope.
- Text search highlights matches; it does not filter paths.
- Panels are not restored after a window reload.
- A 400-file workspace graph is a 6 MB message to the webview (every node lists its paths, with full URIs). Fine at that size; worth compacting for much larger suites.
