# FeatureView

[![VS Code Marketplace](https://img.shields.io/visual-studio-marketplace/v/jungsterh.feature-view?label=VS%20Code%20Marketplace)](https://marketplace.visualstudio.com/items?itemName=jungsterh.feature-view)
[![Open VSX](https://img.shields.io/open-vsx/v/jungsterh/feature-view?label=Open%20VSX)](https://open-vsx.org/extension/jungsterh/feature-view)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

A read-only VS Code viewer for Gherkin `.feature` files. Read specifications like documentation, and explore the behavior they specify as one graph of shared scenario paths.

In a large suite it is hard to see which scenarios share their setup, where they branch, and what a scenario outline really expands to. FeatureView shows you. It is for anyone who reads specs: developers, testers, analysts and reviewers.

![Clicking a step in the behavior graph scrolls the preview to it; moving through scenarios in the preview highlights each one's path in the graph; widening the scope to the workspace joins two feature files in one graph](media/demo.gif)

- **Never changes your files.** FeatureView only reads them. It makes no network requests and collects no telemetry.
- **Works with any tool that uses Gherkin:** Cucumber (Java, JavaScript, Ruby), SpecFlow, Reqnroll, Behave, Behat, Karate and others.
- **Runs in VS Code and editors built on it**, such as Cursor, Windsurf, Kiro, Google Antigravity and VSCodium.

## Install

Search for **FeatureView** in the Extensions view, or run:

```
code --install-extension jungsterh.feature-view
```

In Cursor, Windsurf, VSCodium and other editors that use Open VSX, the same ID works with that editor's command (for example `cursor --install-extension jungsterh.feature-view`).

## Quick start

1. Open a `.feature` file.
2. Click **Open Preview and Graph to the Side** in the editor title bar, or press `Ctrl+K V` (`Cmd+K V` on Mac). The preview opens beside the editor and the behavior graph below it.
3. Click a scenario in the preview to highlight its path in the graph, or click a step in the graph to find it in the preview.

![The preview of checkout.feature above its behavior graph, with the "Pay by card" scenario's path highlighted](media/screenshot-sample-1.png)

## Feature preview

Shows a feature file the way you would read it in a document:

- Features, rules, backgrounds, scenarios, outlines, examples, tags, data tables and doc strings.
- A scenario outline is shown as one scenario per example row, with the row's values filled in and highlighted ("Pay with a voucher of **1.00**"). The **Template** tab shows the outline as written, with its Examples tables.
- Updates as you type, including unsaved edits.
- A file that does not parse shows the errors above its source.

**Open Preview** (`Ctrl+Shift+V`, `Cmd+Shift+V` on Mac) opens only the preview, in place of the editor.

Like Markdown preview, the preview follows the `.feature` file you are editing. To keep it on one file, run **Toggle Preview Locking** from the preview's `...` menu (its title changes to `[Preview] name`), or open one with **FeatureView: Open Locked Preview to the Side**.

## Behavior graph

Each scenario is a path from **Start**, read left to right. Scenarios that begin with the same steps share those steps, across files too, and split where their steps differ.

- **Scope:** the graph starts with the current file. Choose **This folder** (including subfolders) or **Workspace folder** to widen it.
- **Tags** filters with a Cucumber tag expression such as `@smoke and not @wip`. Tags are inherited from the feature, rule and examples.
- **Find** highlights matching steps. **Scenario** highlights one path.
- **Scenario outlines** are shown once, with their `<placeholders>` (dashed border). Select the last step to read each example row as a filled-in scenario; **Show path** adds that row to the graph as its own path.
- **Details:** select a step to see every line it is written on and every scenario that passes through it.

The graph shows the paths your feature files **specify**. It does not show every possible ordering of steps, and it says nothing about what your code does at runtime.

To open the graph alone (for example for a folder), run **FeatureView: Open Behavior Graph** from the Command Palette or right-click a `.feature` file in the Explorer.

## Reference

### Keyboard

| Where | Keys | |
|---|---|---|
| Preview | `↓`/`↑` or `j`/`k` | Move between sections |
| Preview | `Enter`, or double-click | Open that line in the editor |
| Graph (click it first) | `→`/`←` | Move along a path |
| Graph | `↑`/`↓` | Move between branches |
| Graph | `Enter` | Open the step's source |
| Graph | `+`/`-`, or double-click | Expand or collapse hidden steps |

In the graph, scroll to move around, Shift+scroll to move sideways, and Ctrl+scroll (or the toolbar) to zoom. **Start** jumps back to the beginning.

### Reading the graph

- A **double border** marks a step where a scenario ends, even when longer scenarios continue past it.
- A **dashed border** marks an outline step with `<placeholders>`.
- A **dotted border** marks a step whose later steps are hidden. Large graphs show the first steps and hide deeper ones; expand them one branch at a time.
- Steps with the same text but a different history are kept apart.
- The legend in the graph's top-right corner explains the borders. Click **×** to hide it and **Legend** to bring it back.
- Files that fail to parse are left out and listed above the graph.

### Settings

| Setting | Default | |
|---|---|---|
| `featureView.graph.maxVisibleNodes` | 250 | Steps shown before deeper steps are hidden. |
| `featureView.graph.maxFiles` | 2000 | Most files read for a folder or workspace graph. `files.exclude` is respected. |

## Feedback

Found a bug or have an idea? [Open an issue](https://github.com/jungsterh/feature-view/issues). See the [changelog](CHANGELOG.md) for what changed, and [CONTRIBUTING.md](CONTRIBUTING.md) to build and test FeatureView yourself.

## License

MIT
