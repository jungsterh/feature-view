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
- Preserve source URI, line, scenario identity and occurrence counts for each node and edge.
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

## Non-goals
Editing feature files in the preview, generating specs, test execution/tracking, AI orchestration, cloud services, custom specification format.

## Verification
Use ordinary automated tests for parser mapping, prefix aggregation, source provenance and rendering. Test shared prefixes, branching, backgrounds, outlines, tables, malformed input and multi-root workspaces.
