# FeatureView

A read-only VS Code viewer for Gherkin feature files. Read specifications like documentation and explore shared behavior paths across a project.

## Planned capabilities

- Render .feature files with readable scenarios, rules, backgrounds, tables and examples.
- Browse feature files by workspace folder.
- Explore an aggregated directed behavior graph that shares common scenario prefixes.
- Select a graph node to inspect its source steps and associated scenarios.
- Show whether a step definition matches, where supported. A match is not proof of passing behavior.

## Development

See [REQUIREMENTS.md](REQUIREMENTS.md), [PROGRESS.md](PROGRESS.md) and [AGENTS.md](AGENTS.md).

Run `npm install` and `npm run compile`, then press F5 in VS Code. The initial command is a placeholder, not a working preview.

The project is local-first and read-only with respect to feature files. No test runner or editor replacement is planned.

## Status

Early development. The scaffold is not a published extension.
