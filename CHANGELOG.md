# Changelog

## 0.1.1 (2026-12-06)

- Clearer Marketplace and Open VSX listing: display name, description, search keywords, Testing category, and a README with a demo GIF, quick start and install instructions.
- Graph: when a step branches, its branches now share one line instead of several lines a few pixels apart.

## 0.1.0 (2026-12-06)

First release.

- Read-only preview of `.feature` files with live refresh, parse errors, theme colors and keyboard navigation. Scenario outlines are shown as one filled-in scenario per example row, with the template on its own tab.
- Behavior graph of the scenario paths in a file, folder or workspace folder, with shared prefixes, path ends, outline templates and expandable example rows, tag-expression filter, step search, scenario highlighting and progressive expansion.
- Preview and graph are linked: selecting a step in one highlights it in the other.
- The graph's legend floats in its corner and can be hidden and brought back.
- Development: FeatureView's own behavior is specified in `features/` and run as Cucumber scenarios (`npm run test:behavior`).
