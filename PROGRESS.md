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
- `src/core/`: pure parsing adapter, paths, trie, filters, visibility, preview HTML, scope rules, preview↔graph link mapping (`link.ts`). No VS Code imports.
- `src/shared/protocol.ts`: webview messages and their validators.
- `src/vscode/`: panels, file discovery, CSP shell. `src/webview/`: browser scripts. `media/`: stylesheets.

## Directions taken
Release scope and graph model are in REQUIREMENTS.md. Implementation and UI directions not recorded there:
- Paths come from Gherkin pickles, not from walking the AST: [docs/adr/0001](docs/adr/0001-paths-from-gherkin-pickles.md).
- Preview and graph stay **two linked panels**, not one merged view (owner, 2026-12-04). Selecting a step in one highlights it in the other; outline steps map to the template path. Node ids from the webview are checked against the last graph sent.
- The preview **follows the active `.feature` editor**, like Markdown preview, with Toggle Preview Locking and Open Locked Preview to the Side. One unlocked preview is reused.
- **Open Preview to the Side** also opens the graph in an editor group below the preview (owner, 2026-12-04). The graph button left the editor title bar; it stays in the Command Palette and Explorer context menu.
- Graph is laid out **left to right at 100% zoom**, Start at the left and kept on screen. It scrolls instead of shrinking in narrow panels. Wheel scrolls, Shift+wheel scrolls sideways, Ctrl+wheel zooms about 10% a notch. Keyboard works in both panels.
- Graph details sit **below the graph at every width**, with sections and example rows in columns. Example rows read as filled-in scenarios.
- Outline preview has Template and Examples tabs. Examples shows one filled-in scenario per row, with the substituted values marked.
- Styling follows shadcn/ui patterns built on VS Code theme variables (`media/base.css`), so Dark, Light and High Contrast themes work without per-theme CSS.
- Visual checks run in an isolated VS Code profile (`npm run test:visual`, `FV_MODE=interact|large|link`). Screenshots capture only the test window while it is in front, and simulated input only goes to that window.

## Evidence (latest, 2026-12-04)
- `npm run compile` passes; 51 unit tests and 6 integration tests pass in VS Code 1.149.0. Webviews post `ready` only after their bundled script loads, so the integration tests also show the scripts run under the CSP.
- `vsce package` builds an 11-file, 200 KB .vsix (measured 2026-12-03).
- Screenshots checked by eye (2026-12-03/04): editor title buttons, preview, graph in file and folder scope, skipped-file warning, linked highlighting, preview-above-graph layout, details below the graph, Light Modern and High Contrast themes. No visual recheck since the last layout change.
- Scale (`FV_MODE=large`, 400 files, 2,800 paths, 1,291 steps): workspace graph 0.6–1.7 s, rebuild after an edit 0.6 s, preview 0.3 s; 246 steps shown, the rest hidden.

## Open review findings (2026-12-04, all still present in code)
1. Preview: background titles reach `cardHeader` unescaped (`src/core/previewHtml.ts:79`); a background named `<strong>x</strong>` renders as markup. Escape it as for scenarios. CSP is in place; script execution was not demonstrated.
2. Preview: a single unnamed, untagged Examples group loses its description in both tabs (`src/core/previewHtml.ts:138`, `:248`). Count the description when deciding to show the group, and render it in the Template tab.
3. Graph: example-row details drop data tables and doc strings (`src/core/graph.ts:158`). Keep and render step arguments in row details.
4. Graph: step identity includes the template flag (`src/core/graph.ts:82`), so a literal step and an outline step with the same type, text and argument become two nodes. This breaks the approved step identity. Keep template metadata outside the identity key.
5. Graph: disk changes outside the workspace do not refresh a file/folder graph (`src/vscode/graphPanel.ts:136`, watcher is `**/*.feature` in the workspace only). Watch the actual scope, including external paths.

Reproductions are local and git-ignored: `.vscode-test/review-checks.ts` (findings 1–4) and `.vscode-test/review-integration.cjs` (finding 5). The standard suites are unchanged.

## Plan to v0.1
1. Fix findings 1–5, each with a regression test in the standard suites (unit for 1–4, integration for 5).
2. Re-run compile, unit, integration and a visual pass in Dark, Light and High Contrast themes.
3. Owner's manual check of the preview and graph.
4. 128×128 `media/icon.png` and `"icon"` in package.json; README screenshots.
5. Bump version to 0.1.0 and date the CHANGELOG entry.
6. Install the .vsix in a clean VS Code profile.
7. Owner: create the Marketplace publisher and Open VSX namespace, then run `vsce publish` and `ovsx publish`.

## Next action
Plan step 1: fix finding 4 (step identity) first, because it changes graph shape and may move other expectations. Then fix 1–3 and 5.

## Known limitations
- The graph re-parses changed files only, but rebuilds the whole trie on every change in scope.
- Text search highlights matches; it does not filter paths.
- Panels are not restored after a window reload.
- A 400-file workspace graph is a 6 MB message to the webview (each node lists its paths with full URIs). Fine at that size; worth compacting for much larger suites.
