# Progress

## Current milestone
v0.1 Marketplace release: FV-01 preview and FV-03 graph (scope in REQUIREMENTS.md, "Release v0.1").

| ID | Capability | Status |
|---|---|---|
| FV-01 | Feature preview | Implemented; review findings fixed |
| FV-02 | Project explorer | Deferred past v0.1 |
| FV-03 | Aggregated graph | Implemented; review findings fixed |
| FV-04 | Step definition discovery | Deferred past v0.1 |

## Layout
- `src/core/`: pure parsing adapter, paths, trie, filters, visibility, preview HTML, scope rules, preview↔graph link mapping (`link.ts`). No VS Code imports.
- `src/shared/protocol.ts`: webview messages and their validators.
- `src/vscode/`: panels, file discovery, CSP shell. `src/webview/`: browser scripts. `media/`: stylesheets and icon.
- `features/`: FeatureView's own behavior in Gherkin (preview, graph, scope), run by Cucumber (`npm run test:behavior`, config in `cucumber.mjs`) against `src/core/`. VS Code behavior stays in `test/integration/`.

## Directions taken
Release scope and graph model are in REQUIREMENTS.md. Implementation and UI directions not recorded there:
- A node's step is marked as an outline template when any path through it reaches it with an outline step. The template flag is not part of Step identity.
- A file or folder graph outside every workspace folder gets its own file watcher on that scope; the workspace `**/*.feature` watcher does not see it.
- Paths come from Gherkin pickles, not from walking the AST: [docs/adr/0001](docs/adr/0001-paths-from-gherkin-pickles.md).
- Preview and graph stay **two linked panels**, not one merged view (owner, 2026-12-04). Selecting a step in one highlights it in the other; outline steps map to the template path. Node ids from the webview are checked against the last graph sent.
- The preview **follows the active `.feature` editor**, like Markdown preview, with Toggle Preview Locking and Open Locked Preview to the Side. One unlocked preview is reused.
- **Open Preview to the Side** also opens the graph in an editor group below the preview (owner, 2026-12-04). The graph button left the editor title bar; it stays in the Command Palette and Explorer context menu.
- Graph is laid out **left to right at 100% zoom**, Start at the left and kept on screen. It scrolls instead of shrinking in narrow panels. Wheel scrolls, Shift+wheel scrolls sideways, Ctrl+wheel zooms about 10% a notch. Keyboard works in both panels.
- Graph details sit **below the graph at every width**, with sections and example rows in columns. Example rows read as filled-in scenarios.
- Outline preview has Template and Examples tabs. Examples shows one filled-in scenario per row, with the substituted values marked.
- Styling follows shadcn/ui patterns built on VS Code theme variables (`media/base.css`), so Dark, Light and High Contrast themes work without per-theme CSS. Outline steps, placeholders and filled-in values use the theme's link blue (`--vscode-textLink-foreground`), chosen by the owner over purple and teal (2026-12-06).
- The graph legend floats over the graph's top-right corner. It can be hidden and brought back, and the webview remembers the choice (owner, 2026-12-06). Its samples are canvases drawn with the graph's own node fill, border color, width and dash (`BORDERS` in `src/webview/graph.ts`), so they match the nodes in every theme.
- Visual checks run in an isolated VS Code profile (`npm run test:visual`, `npm run test:visual:light`, `--theme=dark|light|hc`, `FV_MODE=interact|large|link`). Screenshots capture only the test window while it is in front, and simulated input only goes to that window.

## Evidence (latest, 2026-12-06)
- `npm run compile` passes; 57 unit tests, 20 behavioral scenarios (99 steps) and 7 integration tests pass in VS Code 1.149.0. Against the code before the review fixes, 4 scenarios fail, one for each fix they cover. Webviews post `ready` only after their bundled script loads, so the integration tests also show the scripts run under the CSP.
- The 2026-12-04 review findings (unescaped background title, missing Examples description, row details without step arguments, template flag in step identity, no refresh outside the workspace) each have a regression test that fails on the old code and passes now.
- `vsce package` builds `feature-view-0.1.0.vsix`: 13 files, 211 KB, with `media/icon.png`; the icon source and README screenshot are left out (2026-12-06). Installed into a clean profile, it shows as `jungsterh.feature-view@0.1.0`, and the 7 integration tests pass against the installed copy (bundle only, no `node_modules`).
- Screenshots checked by eye (2026-12-03/04): editor title buttons, preview, graph in file and folder scope, skipped-file warning, linked highlighting, preview-above-graph layout, details below the graph, Light Modern and High Contrast themes. 2026-12-06 tour in Dark Modern and Light Modern: floating legend in the graph's corner, outline steps in link blue, legend samples matching the nodes (hidden-steps sample checked against the 400-file graph), preview and graph below it. High Contrast tour checked the same day. Not checked in screenshots: hiding and showing the legend, example-row details with a data table or doc string.
- Branch trunks (2026-12-07): edges bend 35 px after their source, so a step's branches share one vertical line; checked in `FV_MODE=demo` frames (file and workspace scope, highlighted path drawn on top). 57 unit tests pass; the edge style has no automated test.
- Scale (`FV_MODE=large`, 400 files, 2,800 paths, 1,291 steps): workspace graph 0.6–1.7 s, rebuild after an edit 0.6 s, preview 0.3 s; 246 steps shown, the rest hidden.

## Plan to v0.1
1. Done (2026-12-06): review findings fixed with regression tests.
2. Done (2026-12-06): compile, unit, behavioral and integration tests; visual tour in Dark, Light and High Contrast.
3. Done (2026-12-06): owner's manual check of the preview and graph.
4. Icon done (2026-12-06): `media/icon.png` is 128×128, resized from the 2000×2000 source `media/fv-icon.png`, and set as `"icon"` in package.json. README media (2026-12-07): `media/demo.gif` (6 frames, 410 KB: graph click shows the step in the preview, preview scenarios highlight their paths, workspace scope) recorded by `FV_MODE=demo` and built by `scripts/demo-gif.py`; `media/screenshot-sample-1.png` is now a frame of the same run (Pay by card path highlighted, no personal toolbar icons). README restructured for the Marketplace (pitch, demo, quick start, reference); build and test notes moved to CONTRIBUTING.md. Both images are left out of the .vsix; the Marketplace page loads them from the GitHub repository, so they must be pushed before publishing.
5. Done (2026-12-06): version 0.1.0, CHANGELOG entry dated.
6. Done (2026-12-06): .vsix built, installed in a clean profile, integration tests pass against it. Owner to glance at the extension page and icon in that profile.
7. Owner: create the Marketplace publisher and Open VSX namespace, then run `vsce publish` and `ovsx publish`.

## Next action
Plan step 7 (owner): commit and push, including `media/demo.gif` and `media/screenshot-sample-1.png`; create the Marketplace publisher and Open VSX namespace `jungsterh`; run `vsce publish` and `ovsx publish` (or publish the built `feature-view-0.1.0.vsix`).

## Open questions
- The graph takes a lot of screen space below the preview. The owner would like a reference to the graph that other tools can use. Not decided; anything like export is outside v0.1 scope and needs approval.

## Known limitations
- The graph re-parses changed files only, but rebuilds the whole trie on every change in scope.
- Text search highlights matches; it does not filter paths.
- Panels are not restored after a window reload.
- A 400-file workspace graph is a 6 MB message to the webview (each node lists its paths with full URIs). Fine at that size; worth compacting for much larger suites.
