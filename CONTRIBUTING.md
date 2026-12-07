# Contributing to FeatureView

FeatureView is a read-only viewer and graph explorer. Before proposing a feature, read [REQUIREMENTS.md](REQUIREMENTS.md) for what is in scope, and [GLOSSARY.md](GLOSSARY.md) for the terms used in code and docs. [PROGRESS.md](PROGRESS.md) has the current state and the directions taken so far. Coding agents should follow [AGENTS.md](AGENTS.md).

## Build and test

```
npm install
npm run compile            # type-check and bundle
npm test                   # unit tests
npm run test:behavior      # behavioral tests: the scenarios in features/ (Cucumber)
npm run test:integration   # runs inside a downloaded VS Code
npm run test:visual        # Windows: drives your installed VS Code, saves screenshots to .vscode-test/screenshots
npm run test:visual:light  # the same in Light Modern, screenshots in .vscode-test/screenshots/light
                           # FV_MODE=interact (wheel, keyboard), large (400 files), link or demo; --theme=dark|light|hc
```

Press F5 in VS Code to try the extension. `examples/` has sample feature files.

`features/` specifies FeatureView's own behavior in Gherkin, so it is also a sample to open in FeatureView.

## README demo GIF

`media/demo.gif` is recorded from the extension, not by hand (Windows, needs Python with Pillow):

```
FV_MODE=demo npm run test:visual -- .vscode-test/screenshots/demo
python scripts/demo-gif.py
```

The first command opens VS Code in a 1920×1080 window and clicks inside it, so leave the mouse alone until it finishes.
