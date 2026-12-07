# Publishing FeatureView

Two registries cover every VS Code-based editor:

| Registry | Editors that install from it |
|---|---|
| [VS Code Marketplace](https://marketplace.visualstudio.com/manage) | VS Code, VS Code Insiders, github.dev / Codespaces |
| [Open VSX](https://open-vsx.org) | Cursor, Windsurf, Kiro, Google Antigravity, Trae, VSCodium, IBM Bob, Ona (Gitpod), Eclipse Theia, code-server |

The publisher ID / namespace is `jungsterh` everywhere, because it must match `"publisher"` in package.json exactly (Open VSX is case-sensitive).

## First release (v0.1.0), done by hand once

Trusted publishing on Open VSX only works for an extension that already has a version, so the first upload is manual. Use the already-built `feature-view-0.1.0.vsix` for both registries.

### VS Code Marketplace

Azure DevOps global PATs were retired on 2026-12-01, so the first upload goes through the web portal and later releases use Trusted Publishing. Neither needs a PAT.

1. Sign in at https://marketplace.visualstudio.com/manage with a Microsoft account.
2. **Create publisher**: ID `jungsterh` (permanent), Name `jungsterh` or a display name.
3. **New extension → Visual Studio Code**, upload `feature-view-0.1.0.vsix`. The Marketplace scans it for a few minutes before it goes live.
4. Open the publisher → **Trusted Publishing** → **Create**:
   - Repository owner: `jungsterh`
   - Repository name: `feature-view`
   - Workflow filename: `release.yml`
   - Environment: leave empty

### Open VSX

1. Create an Eclipse account at https://accounts.eclipse.org/user/register and fill **GitHub Username** with `jungsterh`.
2. Log in to https://open-vsx.org with GitHub. On **Profile**, click **Log in with Eclipse**, then **Show Publisher Agreement → Agree**.
3. **Settings → Access Tokens → Generate New Token**. Copy it; it's shown once.
4. In a terminal in this folder:
   ```
   npx ovsx create-namespace jungsterh -p <token>
   npx ovsx publish feature-view-0.1.0.vsix -p <token>
   ```
5. **Settings → Trusted Publishers**: namespace `jungsterh`, GitHub Actions, owner `jungsterh`, repo `feature-view`, workflow `release.yml`, no environment.
6. Delete the access token in Settings; CI doesn't need it.
7. Optional, for the "verified" badge: open an issue at https://github.com/EclipseFdn/open-vsx.org/issues titled `Claiming namespace jungsterh`.

Cursor mirrors Open VSX on a schedule, so a new version can take a few hours to show up in Cursor's search.

## Every release after that

1. Bump `version` in package.json and add a CHANGELOG entry.
2. Commit, then tag and push:
   ```
   git tag v0.1.1
   git push origin main v0.1.1
   ```
3. `.github/workflows/release.yml` runs the tests, packages once, and publishes the same .vsix to the Marketplace, Open VSX and a GitHub release.

The workflow fails before publishing if the tag doesn't match package.json.

## Editors that don't use VS Code extensions

JetBrains IDEs, Visual Studio, Zed, Neovim and Sublime Text each have their own plugin system, so a .vsix can't be published there. Reaching them means a port (for JetBrains, a Kotlin plugin whose JCEF web view could reuse `out/webview/*.js`).
