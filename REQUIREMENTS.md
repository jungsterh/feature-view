# Requirements

## Goal
Make existing Gherkin specifications readable and navigable, with an aggregated graph of specified behavior. Preserve the original files.

## FV-01 — Feature preview
- Open a .feature file as a read-only preview or beside its source.
- Render features, descriptions, rules, backgrounds, scenarios, outlines, examples, tags, data tables and doc strings.
- Refresh when source changes, including unsaved edits; show parse errors without hiding the source.
- Respect VS Code themes and support keyboard navigation.

## FV-02 — Project explorer
- Discover .feature files across workspace roots; respect exclusions.
- Group by workspace and relative folder; allow navigation to the preview and source.
- Refresh on creation, deletion and rename.

## FV-03 — Aggregated behavior graph
- Construct scenario paths from the parsed Gherkin model, including applicable backgrounds.
- Share identical ordered prefixes using a trie. Identity includes effective step type, text and arguments (tables/doc strings).
- Preserve source URI, line, scenario identity and path counts for each node and edge.
- Keep distinct paths distinct; do not invent transitions by globally merging equal labels.
- Represent outline templates and examples explicitly; do not imply that unlisted combinations are possible.
- Support zoom, pan, node selection, scenario highlighting, filters and source navigation.
- Limit rendering for large workspaces with scope selection and progressive expansion.
- Show specified paths only; never claim exhaustive runtime behavior.

## FV-04 — Step definition discovery (later)
- Initially support explicit, documented adapters for selected Cucumber implementations.
- Distinguish matched, undefined, ambiguous and unknown/unsupported.
- A matched definition is not a passed test or proof of correct implementation.
- Do not execute arbitrary project code for discovery by default.

## Glossary
Domain terms (path, step identity, behavior graph, scope and others) are defined in [GLOSSARY.md](GLOSSARY.md). Architecture decisions are in [docs/adr/](docs/adr/).

## Release v0.1 (decided 2026-12-02)
- Ships FV-01 and FV-03. FV-02 and FV-04 come after v0.1; VS Code's file explorer is used in the meantime.
- Preview works like Markdown preview: "Open Preview" and "Open Preview to the Side" in the editor title bar of `.feature` files. The source stays the default editor.
- Graph opens on the active file's scope and can be widened to its folder or the workspace. Within a scope, paths from different features share one root, so identical prefixes merge across files and each node lists every source location.
- Outlines: one template path with `<placeholders>`; its end node lists example rows, and each row can be expanded into its own concrete path.
- Graph filters: tag filter (tags are inherited), text search, scenario picker that highlights one path.
- Graph model (decided 2026-12-03):
  - Step identity uses the text exactly as parsed, with no case or whitespace normalization. A step whose type cannot be resolved is Unknown and never matches a Given/When/Then step.
  - Each node records path ends, so a path that ends inside a longer path stays visible.
  - A node's count is the number of paths through it; its source locations are the distinct step lines. These are separate fields.
  - Folder scope includes subfolders. Workspace scope is the root that contains the active file.
  - A file in scope that fails to parse is left out of the graph, with a warning that links to it.
  - The tag filter takes Cucumber tag expressions and keeps or drops whole paths.
- Renderer: Cytoscape.js with the dagre layout, bundled locally and served under a strict webview CSP.
- Published under publisher `jungsterh` with an MIT license to the VS Code Marketplace and Open VSX. The owner publishes by hand with their own tokens; CI publishing comes after v0.1.

## Non-goals
Editing feature files in the preview, generating specs, test execution/tracking, AI orchestration, cloud services, custom specification format.

## Verification
Use ordinary automated tests for parser mapping, prefix aggregation, source provenance and rendering. Test shared prefixes, branching, backgrounds, outlines, tables, malformed input and multi-root workspaces.
