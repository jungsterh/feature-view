// Opens the extension in the locally installed VS Code (isolated profile), drives
// it like a user and saves screenshots for a human to check. Windows only (uses
// PowerShell for screenshots, mouse and keyboard).
//
// Usage: node test/integration/visual.mjs [--theme=dark|light|hc] [screenshot dir]
//   FV_MODE=tour      (default) title buttons, preview, outline, graph
//   FV_MODE=interact  real wheel scrolling, Ctrl+wheel zoom, keyboard in preview and graph
//   FV_MODE=large     a generated workspace of many files, with timings
//   FV_MODE=link      preview and graph side by side, selection in each shown in the other
//   FV_MODE=demo      frames for the README GIF, in a 1920×1080 window (then: python scripts/demo-gif.py)
//   --theme=light     Light Modern; screenshots go to a folder named for the theme
//   FV_THEME="Default Light Modern" | "Default High Contrast" | ... (any installed theme)
import { runTests } from '@vscode/test-electron';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const mode = process.env.FV_MODE ?? 'tour';
const themes = { dark: 'Default Dark Modern', light: 'Default Light Modern', hc: 'Default High Contrast' };
const args = process.argv.slice(2);
const themeKey = args.find((arg) => arg.startsWith('--theme='))?.slice('--theme='.length);
if (themeKey && !(themeKey in themes)) throw new Error(`Unknown theme "${themeKey}"; use ${Object.keys(themes).join(', ')}.`);
const theme = themeKey ? themes[themeKey] : process.env.FV_THEME;
const shotsArg = args.find((arg) => !arg.startsWith('--'));
const shots = path.resolve(shotsArg ?? path.join(root, '.vscode-test', 'screenshots', ...(themeKey ? [themeKey] : [])));
fs.mkdirSync(shots, { recursive: true });
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'featureview-visual-'));
fs.mkdirSync(path.join(profile, 'data', 'User'), { recursive: true });
fs.writeFileSync(
  path.join(profile, 'data', 'User', 'settings.json'),
  JSON.stringify({
    'window.newWindowDimensions': 'maximized',
    'workbench.startupEditor': 'none',
    'git.openRepositoryInParentFolders': 'never',
    'extensions.ignoreRecommendations': true,
    'chat.disableAIFeatures': true,
    ...(theme ? { 'workbench.colorTheme': theme } : {}),
    // A cleaner window for the README GIF.
    ...(mode === 'demo'
      ? { 'editor.minimap.enabled': false, 'workbench.activityBar.location': 'hidden', 'workbench.statusBar.visible': false, 'window.commandCenter': false, 'workbench.layoutControl.enabled': false, 'editor.fontSize': 15 }
      : {}),
  })
);

let workspace = path.join(root, 'examples');
if (mode === 'large') {
  workspace = path.join(profile, 'large');
  generateLargeWorkspace(workspace, 400, 6);
}

const local = path.join(process.env.LOCALAPPDATA ?? '', 'Programs', 'Microsoft VS Code', 'Code.exe');
await runTests({
  // FV_DOWNLOADED=1 uses the test copy of VS Code (e.g. while the installed one updates).
  vscodeExecutablePath: !process.env.FV_DOWNLOADED && fs.existsSync(local) ? local : undefined,
  extensionDevelopmentPath: root,
  extensionTestsPath: path.join(root, 'test', 'integration', 'visual.cjs'),
  extensionTestsEnv: { FV_SCREENSHOT_DIR: shots, FV_MODE: mode },
  launchArgs: [
    workspace,
    `--user-data-dir=${path.join(profile, 'data')}`,
    `--extensions-dir=${path.join(profile, 'extensions')}`,
    '--disable-workspace-trust',
    '--skip-welcome',
    '--skip-release-notes',
  ],
});
console.log(`Screenshots in ${shots}`);

/** Many features that share prefixes, in nested folders, like a real suite. */
function generateLargeWorkspace(dir, files, scenariosPerFile) {
  const areas = ['billing', 'orders', 'accounts', 'search', 'shipping'];
  for (let f = 0; f < files; f++) {
    const area = areas[f % areas.length];
    const folder = path.join(dir, area, `group${Math.floor(f / 50)}`);
    fs.mkdirSync(folder, { recursive: true });
    const lines = [`@${area}`, `Feature: ${area} feature ${f}`, '  Background:', '    Given the user is signed in', `    And the ${area} service is available`, ''];
    for (let s = 0; s < scenariosPerFile; s++) {
      lines.push(
        `  Scenario: ${area} case ${f}.${s}`,
        `    Given a ${area} record of kind ${s % 3}`,
        `    When the user performs action ${(f + s) % 7}`,
        `    Then the result is outcome ${(f * s) % 11}`,
        ''
      );
    }
    lines.push(
      '  Scenario Outline: parameterised <n>',
      '    When the user enters <n>',
      '    Then the total is <total>',
      '    Examples:',
      '      | n | total |',
      '      | 1 | 10    |',
      '      | 2 | 20    |',
      ''
    );
    fs.writeFileSync(path.join(folder, `feature${f}.feature`), lines.join('\n'));
  }
}
