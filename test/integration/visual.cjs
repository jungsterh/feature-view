// Drives the extension like a user and takes screenshots (see visual.mjs).
// Assertions that can be checked through the VS Code API are checked; the
// rest is in the screenshots for a person to look at.
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const vscode = require('vscode');

const shots = process.env.FV_SCREENSHOT_DIR;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function powershell(script) {
  return execFileSync('powershell.exe', ['-NoProfile', '-Command', script], { encoding: 'utf8' });
}

const INPUT = `Add-Type -Namespace W -Name U -MemberDefinition '
[DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
[DllImport("user32.dll")] public static extern void mouse_event(int f, int x, int y, int d, int e);
[DllImport("user32.dll")] public static extern void keybd_event(byte k, byte s, int f, int e);
[DllImport("user32.dll")] public static extern System.IntPtr GetForegroundWindow();
[DllImport("user32.dll")] public static extern int GetWindowThreadProcessId(System.IntPtr h, out int pid);
[DllImport("user32.dll")] public static extern void SwitchToThisWindow(System.IntPtr h, bool alt);
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(System.IntPtr h);
[StructLayout(LayoutKind.Sequential)] public struct RECT { public int L; public int T; public int R; public int B; }
[DllImport("user32.dll")] public static extern bool GetWindowRect(System.IntPtr h, out RECT r);'
# Only ever send input to the test window (its profile folder is featureview-visual-*).
$ids = @((Get-CimInstance Win32_Process -Filter "Name='Code.exe'" | Where-Object { $_.CommandLine -like '*featureview-visual-*' }).ProcessId)
$win = Get-Process -Id $ids -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
if (-not $win) { throw 'FeatureView test window not found' }
$fg = 0; [void][W.U]::GetWindowThreadProcessId([W.U]::GetForegroundWindow(), [ref]$fg)
if ($ids -notcontains $fg) {
  [W.U]::SwitchToThisWindow($win.MainWindowHandle, $true); [void][W.U]::SetForegroundWindow($win.MainWindowHandle)
  Start-Sleep -Milliseconds 400
}
function Assert-TestWindow {
  $fgPid = 0; [void][W.U]::GetWindowThreadProcessId([W.U]::GetForegroundWindow(), [ref]$fgPid)
  if ($ids -notcontains $fgPid) { throw "The test window is not in front (foreground pid $fgPid); no input sent." }
}
Assert-TestWindow`;

/**
 * Capture only the test window, and only when it is in front: a capture of the
 * whole screen could include the user's own windows. Throws otherwise.
 */
function screenshot(name) {
  const file = path.join(shots, `${name}.png`);
  powershell(`${INPUT}
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$r = New-Object W.U+RECT
[void][W.U]::GetWindowRect($win.MainWindowHandle, [ref]$r)
$bmp = New-Object System.Drawing.Bitmap ($r.R - $r.L), ($r.B - $r.T)
$g = [System.Drawing.Graphics]::FromImage($bmp)
Assert-TestWindow
$g.CopyFromScreen($r.L, $r.T, 0, 0, $bmp.Size)
Assert-TestWindow
$bmp.Save('${file.replace(/'/g, "''")}', [System.Drawing.Imaging.ImageFormat]::Png)`);
  console.log(`screenshot: ${file}`);
}

/** Left-click at screen pixel coordinates, only into the test window. */
function clickAt(x, y) {
  powershell(`${INPUT}
[W.U]::SetCursorPos(${x}, ${y}); Start-Sleep -Milliseconds 150
Assert-TestWindow
[W.U]::mouse_event(2, 0, 0, 0, 0); [W.U]::mouse_event(4, 0, 0, 0, 0)`);
}

/** Wheel notches at a point; negative is down. modifier: 0x10 Shift, 0x11 Ctrl. Only into the test window. */
function wheelAt(x, y, notches, modifier) {
  const down = modifier ? `[W.U]::keybd_event(${modifier}, 0, 0, 0);` : '';
  const up = modifier ? `[W.U]::keybd_event(${modifier}, 0, 2, 0);` : '';
  powershell(`${INPUT}
[W.U]::SetCursorPos(${x}, ${y}); Start-Sleep -Milliseconds 100
Assert-TestWindow
${down}
try { for ($i = 0; $i -lt ${Math.abs(notches)}; $i++) { Assert-TestWindow; [W.U]::mouse_event(0x0800, 0, 0, ${notches < 0 ? -120 : 120}, 0); Start-Sleep -Milliseconds 40 } }
finally { ${up} }`);
}

/** Press keys, in SendKeys syntax, e.g. '{RIGHT}', 'j'. Only into the test window. */
function keys(...sequence) {
  powershell(`${INPUT}
Add-Type -AssemblyName System.Windows.Forms
${sequence.map((key) => `Assert-TestWindow; [System.Windows.Forms.SendKeys]::SendWait('${key}'); Start-Sleep -Milliseconds 250`).join('\n')}`);
}

/** Restore the test window from maximized and give it a fixed size at the top-left of the screen. */
function resizeWindow(width, height) {
  powershell(`${INPUT}
Add-Type -Namespace W -Name M -MemberDefinition '
[DllImport("user32.dll")] public static extern bool ShowWindow(System.IntPtr h, int c);
[DllImport("user32.dll")] public static extern bool MoveWindow(System.IntPtr h, int x, int y, int w, int ht, bool r);'
[void][W.M]::ShowWindow($win.MainWindowHandle, 9)
Start-Sleep -Milliseconds 300
[void][W.M]::MoveWindow($win.MainWindowHandle, 0, 0, ${width}, ${height}, $true)
Start-Sleep -Milliseconds 800`);
}

/** Screen geometry of the maximized window, from the virtual screen size. */
function screen() {
  const [width, height] = powershell(`Add-Type -AssemblyName System.Windows.Forms
$b = [System.Windows.Forms.SystemInformation]::VirtualScreen; "$($b.Width) $($b.Height)"`)
    .trim()
    .split(' ')
    .map(Number);
  return { width, height };
}

async function waitFor(description, check, timeoutMs = 60000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const value = check();
    if (value) return value;
    await sleep(50);
  }
  throw new Error(`Timed out waiting for ${description}`);
}

async function prepare() {
  await vscode.commands.executeCommand('workbench.action.closeAllEditors');
  await vscode.commands.executeCommand('workbench.action.closeAuxiliaryBar').then(undefined, () => {});
  await vscode.commands.executeCommand('workbench.action.closePanel');
  await vscode.commands.executeCommand('notifications.clearAll').then(undefined, () => {});
}

const modes = {
  async tour(hooks, folder) {
    const feature = await vscode.workspace.openTextDocument(vscode.Uri.joinPath(folder, 'checkout.feature'));
    await vscode.window.showTextDocument(feature);
    await sleep(2500);
    screenshot('1-editor-title-buttons');

    await vscode.commands.executeCommand('featureView.openPreviewToSide');
    await sleep(3000);
    screenshot('2-preview');

    await vscode.commands.executeCommand('workbench.action.closeAllEditors');
    await vscode.window.showTextDocument(feature, vscode.ViewColumn.One);
    await vscode.commands.executeCommand('featureView.openGraph');
    await sleep(4000);
    hooks.sendGraphMessage({ type: 'setScope', scope: 'folder' });
    await sleep(2500);
    await vscode.commands.executeCommand('workbench.action.closeEditorsInOtherGroups');
    await sleep(2500);
    screenshot('3-graph');
  },

  async interact(hooks, folder) {
    const { width, height } = screen();
    const feature = await vscode.workspace.openTextDocument(vscode.Uri.joinPath(folder, 'checkout.feature'));

    // Preview keyboard: j moves to the first section, j again to the background, Enter opens it.
    await vscode.window.showTextDocument(feature);
    await vscode.commands.executeCommand('featureView.openPreviewToSide');
    await sleep(3000);
    clickAt(Math.round(width * 0.97), Math.round(height * 0.85));
    keys('j', 'j');
    await sleep(500);
    screenshot('i1-preview-keyboard-focus');
    keys('{ENTER}');
    await sleep(1500);
    const previewLine = vscode.window.activeTextEditor?.selection.active.line;
    console.log(`preview Enter opened line ${previewLine + 1}`);
    assert.equal(previewLine + 1, 5, 'j j Enter in the preview opens the Background line');

    // Graph: wide, file scope.
    await vscode.commands.executeCommand('workbench.action.closeAllEditors');
    await vscode.window.showTextDocument(feature, vscode.ViewColumn.One);
    await vscode.commands.executeCommand('featureView.openGraph');
    await sleep(3000);
    await vscode.commands.executeCommand('workbench.action.closeEditorsInOtherGroups');
    await sleep(2500);
    screenshot('i2-graph-start');

    const cx = Math.round(width * 0.45);
    const cy = Math.round(height * 0.5);
    wheelAt(cx, cy, -4);
    await sleep(700);
    screenshot('i3-graph-wheel-down');
    wheelAt(cx, cy, -6, 0x10);
    await sleep(700);
    screenshot('i4-graph-shift-wheel');
    wheelAt(cx, cy, 3, 0x11);
    await sleep(700);
    screenshot('i5-graph-ctrl-wheel-zoom-in');

    // Keyboard: focus the graph, Start is selected with →, its first step with → again, Enter opens it.
    clickAt(Math.round(width * 0.2), Math.round(height * 0.85));
    await sleep(300);
    keys('{RIGHT}', '{RIGHT}');
    await sleep(700);
    screenshot('i6-graph-keyboard-select');
    keys('{ENTER}');
    await sleep(1500);
    const graphLine = vscode.window.activeTextEditor?.selection.active.line;
    console.log(`graph Enter opened line ${graphLine + 1}`);
    assert.equal(graphLine + 1, 6, '→ → Enter in the graph opens "Given the customer is signed in"');
  },

  async link(hooks, folder) {
    // Editor | preview | graph, then select in each and look at the other.
    const feature = vscode.Uri.joinPath(folder, 'checkout.feature');
    await vscode.window.showTextDocument(feature, { viewColumn: vscode.ViewColumn.One });
    await vscode.commands.executeCommand('featureView.openPreviewToSide');
    await waitFor('preview', () => hooks.lastPreviewHtml);
    await vscode.window.showTextDocument(feature, { viewColumn: vscode.ViewColumn.One });
    await vscode.commands.executeCommand('featureView.openGraph');
    const update = await waitFor('graph', () => hooks.lastGraphUpdate);
    await vscode.commands.executeCommand('workbench.action.moveEditorToNextGroup');
    await sleep(3000);

    const declined = update.graph.nodes.find((node) => node.step?.text === 'the card is declined');
    hooks.sendGraphMessage({ type: 'selectNode', nodeId: declined.id });
    await sleep(1500);
    screenshot('k1-graph-step-shown-in-preview');

    const outlineLine = update.graph.paths.find((p) => p.kind === 'template').location.line;
    hooks.sendPreviewMessage({ type: 'select', line: outlineLine });
    await sleep(2500);
    screenshot('k2-preview-outline-highlighted-in-graph');
  },

  /**
   * Frames for the README demo GIF (scripts/demo-gif.py turns them into
   * media/demo.gif). The window is resized to a fixed size so the GIF has the
   * same shape on any monitor. Each frame's hold time goes to frames.json.
   */
  async demo(hooks, folder) {
    const W = 1920;
    const H = 1080;
    resizeWindow(W, H);
    await vscode.commands.executeCommand('workbench.action.closeSidebar');
    const frames = [];
    const frame = (name, holdMs) => {
      screenshot(name);
      frames.push({ file: `${name}.png`, holdMs });
    };

    const feature = vscode.Uri.joinPath(folder, 'checkout.feature');
    await vscode.window.showTextDocument(feature, { viewColumn: vscode.ViewColumn.One });
    await sleep(2500);
    frame('d01-feature-file', 1800);

    await vscode.commands.executeCommand('featureView.openPreviewToSide');
    await waitFor('preview', () => hooks.lastPreviewHtml);
    await waitFor('graph', () => hooks.lastGraphUpdate);
    await sleep(3500);
    frame('d02-preview-and-graph', 2500);

    // Give the preview and graph the whole window: close the text editor's group.
    await vscode.commands.executeCommand('workbench.action.focusFirstEditorGroup');
    await vscode.commands.executeCommand('workbench.action.closeEditorsInGroup');
    await sleep(2500);

    // Click "When the card is declined" in the graph (its place at 100% zoom in this
    // layout): the preview scrolls to that step and outlines it.
    clickAt(1108, 792);
    await sleep(2000);
    frame('d03-graph-click-shows-step-in-preview', 3000);

    // Preview keyboard: click the preview's margin, then j moves from section to
    // section. The graph highlights the path of the scenario that has focus.
    clickAt(W - 60, Math.round(H * 0.3));
    keys('j', 'j', 'j', 'j');
    await sleep(1800);
    frame('d04-preview-scenario-highlights-path', 2800);
    keys('j');
    await sleep(1800);
    frame('d05-next-scenario', 2800);

    hooks.lastGraphUpdate = undefined;
    hooks.sendGraphMessage({ type: 'setScope', scope: 'workspace' });
    await waitFor('workspace graph', () => hooks.lastGraphUpdate);
    await sleep(2500);
    frame('d06-workspace-scope', 3500);

    require('node:fs').writeFileSync(path.join(shots, 'frames.json'), JSON.stringify(frames, null, 2));
  },

  async large(hooks, folder) {
    const files = await vscode.workspace.findFiles('**/*.feature');
    console.log(`workspace has ${files.length} feature files`);
    const first = files.find((uri) => uri.path.endsWith('/feature0.feature'));

    let start = Date.now();
    await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(first));
    await vscode.commands.executeCommand('featureView.openPreviewToSide');
    await waitFor('preview', () => hooks.lastPreviewHtml);
    console.log(`preview: ${Date.now() - start} ms`);

    await vscode.commands.executeCommand('workbench.action.closeAllEditors');
    await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(first), vscode.ViewColumn.One);
    start = Date.now();
    await vscode.commands.executeCommand('featureView.openGraph');
    await waitFor('file graph', () => hooks.lastGraphUpdate);
    console.log(`file graph: ${Date.now() - start} ms`);
    await vscode.commands.executeCommand('workbench.action.closeEditorsInOtherGroups');

    for (const scope of ['folder', 'workspace']) {
      hooks.lastGraphUpdate = undefined;
      start = Date.now();
      hooks.sendGraphMessage({ type: 'setScope', scope });
      const update = await waitFor(`${scope} graph`, () => hooks.lastGraphUpdate);
      console.log(
        `${scope} graph: ${Date.now() - start} ms, ${update.fileCount} files, ${update.graph.paths.length} paths, ${update.graph.nodes.length - 1} steps, ${JSON.stringify(JSON.stringify(update).length)} bytes`
      );
      await sleep(4000);
      screenshot(`l-${scope}`);
    }

    // An edit in scope rebuilds the workspace graph.
    const editor = await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(files[1]), vscode.ViewColumn.Beside);
    hooks.lastGraphUpdate = undefined;
    start = Date.now();
    await editor.edit((edit) => edit.insert(new vscode.Position(editor.document.lineCount, 0), '\n  Scenario: added\n    Given something new\n'));
    await waitFor('rebuild after edit', () => hooks.lastGraphUpdate);
    console.log(`rebuild after an unsaved edit: ${Date.now() - start} ms (includes 300 ms debounce)`);
    await vscode.commands.executeCommand('workbench.action.files.revert');
  },
};

exports.run = async function run() {
  const folder = vscode.workspace.workspaceFolders[0].uri;
  const hooks = await vscode.extensions.getExtension('jungsterh.feature-view').activate();
  await prepare();
  await modes[process.env.FV_MODE ?? 'tour'](hooks, folder);
};
