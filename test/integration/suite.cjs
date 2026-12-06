// Integration suite: runs inside VS Code with the bundled extension loaded.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vscode = require('vscode');

const workspace = path.join(__dirname, 'workspace');

async function waitFor(description, check, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const value = check();
    if (value) return value;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Timed out waiting for ${description}`);
}

function webviewTab(viewType) {
  return vscode.window.tabGroups.all
    .flatMap((group) => group.tabs)
    .find((tab) => tab.input instanceof vscode.TabInputWebview && tab.input.viewType.endsWith(viewType));
}

const tests = {
  async 'contributes the commands'() {
    const commands = await vscode.commands.getCommands(true);
    for (const id of ['featureView.openPreview', 'featureView.openPreviewToSide', 'featureView.openGraph', 'featureView.showSource']) {
      assert.ok(commands.includes(id), `missing ${id}`);
    }
  },

  async 'opens a preview that renders the file and follows unsaved edits'(hooks) {
    const document = await vscode.workspace.openTextDocument(path.join(workspace, 'checkout.feature'));
    const editor = await vscode.window.showTextDocument(document);
    await vscode.commands.executeCommand('featureView.openPreviewToSide');
    await waitFor('the preview tab', () => webviewTab('featureView.preview'));
    await waitFor('rendered preview HTML', () => hooks.lastPreviewHtml?.includes('Checkout'));
    assert.match(hooks.lastPreviewHtml, /Pay with a voucher of <span class="fv-placeholder">&lt;amount&gt;<\/span>/);

    await editor.edit((edit) => edit.replace(new vscode.Range(1, 9, 1, 17), 'Checkout edited'));
    await waitFor('the preview to show the unsaved edit', () => hooks.lastPreviewHtml?.includes('Checkout edited'));
    await vscode.commands.executeCommand('workbench.action.files.revert');
  },

  async 'the preview follows the active feature file until it is locked, like Markdown preview'(hooks) {
    await vscode.commands.executeCommand('workbench.action.closeAllEditors');
    const checkout = vscode.Uri.file(path.join(workspace, 'checkout.feature'));
    const other = vscode.Uri.file(path.join(workspace, 'nested', 'other.feature'));
    const previewTabs = () =>
      vscode.window.tabGroups.all.flatMap((group) => group.tabs).filter((tab) => tab.input instanceof vscode.TabInputWebview && tab.input.viewType.endsWith('featureView.preview'));

    await vscode.window.showTextDocument(checkout, { viewColumn: vscode.ViewColumn.One });
    await vscode.commands.executeCommand('featureView.openPreviewToSide');
    await waitFor('the checkout preview', () => hooks.lastPreviewUri === checkout.toString() && hooks.lastPreviewHtml?.includes('Checkout'));

    // Switching editors switches the same preview; no second preview opens.
    await vscode.window.showTextDocument(other, { viewColumn: vscode.ViewColumn.One });
    await waitFor('the preview to follow other.feature', () => hooks.lastPreviewUri === other.toString() && hooks.lastPreviewHtml?.includes('Nested'));
    await waitFor('the preview title', () => previewTabs()[0]?.label === 'Preview other.feature');
    assert.equal(previewTabs().length, 1);

    // Open Preview to the Side from another file reuses it too.
    await vscode.window.showTextDocument(checkout, { viewColumn: vscode.ViewColumn.One });
    await vscode.commands.executeCommand('featureView.openPreviewToSide');
    await waitFor('the preview back on checkout', () => hooks.lastPreviewUri === checkout.toString());
    assert.equal(previewTabs().length, 1);

    // Locked: the preview stays on checkout when the editor changes.
    await vscode.commands.executeCommand('featureView.openLockedPreviewToSide');
    await waitFor('the locked preview tab', () => previewTabs().some((tab) => tab.label === '[Preview] checkout.feature'));
    hooks.lastPreviewUri = undefined;
    await vscode.window.showTextDocument(other, { viewColumn: vscode.ViewColumn.One });
    await waitFor('the dynamic preview to follow', () => hooks.lastPreviewUri === other.toString());
    await waitFor('both previews', () =>
      JSON.stringify(previewTabs().map((tab) => tab.label).sort()) === JSON.stringify(['Preview other.feature', '[Preview] checkout.feature'])
    );
    await vscode.commands.executeCommand('workbench.action.closeAllEditors');
  },

  async 'Open Preview to the Side opens the preview and, below it, the graph'(hooks) {
    await vscode.commands.executeCommand('workbench.action.closeAllEditors');
    const checkout = vscode.Uri.file(path.join(workspace, 'checkout.feature'));
    hooks.lastGraphUpdate = undefined;
    await vscode.window.showTextDocument(checkout, { viewColumn: vscode.ViewColumn.One });
    await vscode.commands.executeCommand('featureView.openPreviewToSide');
    await waitFor('the graph', () => hooks.lastGraphUpdate);
    const groupOf = (viewType) => vscode.window.tabGroups.all.find((group) => group.tabs.some((tab) => tab.input instanceof vscode.TabInputWebview && tab.input.viewType.endsWith(viewType)));
    const preview = await waitFor('the preview group', () => groupOf('featureView.preview'));
    const graph = await waitFor('the graph group', () => groupOf('featureView.graph'));
    assert.notEqual(preview, graph, 'the graph has its own group');
    assert.equal(vscode.window.tabGroups.all.length, 3, 'editor, preview, graph');
    assert.equal(vscode.window.activeTextEditor?.document.uri.toString(), checkout.toString(), 'the editor keeps focus');

    // Running it again opens nothing new.
    await vscode.commands.executeCommand('featureView.openPreviewToSide');
    await new Promise((resolve) => setTimeout(resolve, 500));
    assert.equal(vscode.window.tabGroups.all.length, 3);
    await vscode.commands.executeCommand('workbench.action.closeAllEditors');
    hooks.lastGraphUpdate = undefined;
  },

  async 'links the preview and the graph both ways'(hooks) {
    await vscode.commands.executeCommand('workbench.action.closeAllEditors');
    const checkout = vscode.Uri.file(path.join(workspace, 'checkout.feature'));
    const other = vscode.Uri.file(path.join(workspace, 'nested', 'other.feature'));
    await vscode.window.showTextDocument(checkout, { viewColumn: vscode.ViewColumn.One });
    await vscode.commands.executeCommand('featureView.openPreviewToSide');
    await waitFor('the checkout preview', () => hooks.lastPreviewUri === checkout.toString());
    hooks.lastGraphUpdate = undefined;
    await vscode.window.showTextDocument(checkout, { viewColumn: vscode.ViewColumn.One });
    await vscode.commands.executeCommand('featureView.openGraph');
    const graph = await waitFor('the graph', () => hooks.lastGraphUpdate);

    // Preview → graph: selecting a scenario, an example row, or the background.
    hooks.sendPreviewMessage({ type: 'select', line: 13 });
    await waitFor('the scenario path highlighted', () => hooks.lastGraphHighlight === `${checkout.toString()}#L13`);
    hooks.sendPreviewMessage({ type: 'select', line: 35 });
    await waitFor('the outline highlighted for its row', () => hooks.lastGraphHighlight === `${checkout.toString()}#L24:template`);
    hooks.sendPreviewMessage({ type: 'select', line: 5 });
    await waitFor('the highlight cleared', () => hooks.lastGraphHighlight === '');

    // Graph → preview: selecting a step highlights its line.
    const declined = graph.graph.nodes.find((node) => node.step?.text === 'the card is declined');
    hooks.sendGraphMessage({ type: 'selectNode', nodeId: declined.id });
    await waitFor('the step highlighted in the preview', () => hooks.lastPreviewHighlight === 21);
    hooks.lastPreviewHighlight = undefined;
    hooks.sendGraphMessage({ type: 'selectNode', nodeId: 'not-a-node' });

    // A step from another file switches the dynamic preview to that file.
    hooks.lastGraphUpdate = undefined;
    hooks.sendGraphMessage({ type: 'setScope', scope: 'folder' });
    const folder = await waitFor('the folder graph', () => hooks.lastGraphUpdate);
    const nothingElse = folder.graph.nodes.find((node) => node.step?.text === 'nothing else happens');
    hooks.sendGraphMessage({ type: 'selectNode', nodeId: nothingElse.id });
    await waitFor('the preview on other.feature', () => hooks.lastPreviewUri === other.toString() && hooks.lastPreviewHighlight === 4);
    await vscode.commands.executeCommand('workbench.action.closeAllEditors');
    hooks.lastGraphUpdate = undefined;
  },

  async 'opens the graph on the file scope, then folder scope with a skipped file'(hooks) {
    const document = await vscode.workspace.openTextDocument(path.join(workspace, 'checkout.feature'));
    await vscode.window.showTextDocument(document, vscode.ViewColumn.One);
    await vscode.commands.executeCommand('featureView.openGraph');
    await waitFor('the graph tab', () => webviewTab('featureView.graph'));
    const update = await waitFor('a graph update', () => hooks.lastGraphUpdate);
    assert.equal(update.scope, 'file');
    assert.deepEqual(update.availableScopes, ['file', 'folder', 'workspace']);
    assert.equal(update.fileCount, 1);
    const names = update.graph.paths.map((p) => p.name).sort();
    assert.deepEqual(names, ['Card is declined', 'Choose express delivery', 'Pay by card', 'Pay with a voucher of <amount>']);
    const background = update.graph.nodes.filter((node) => node.step?.text === 'the customer is signed in');
    assert.equal(background.length, 1);
    assert.equal(background[0].pathCount, 4);

    // Invalid messages are ignored.
    hooks.sendGraphMessage({ type: 'setScope', scope: 'everything' });
    hooks.sendGraphMessage({ type: 'reveal', uri: 'file:///etc/passwd', line: 1 });

    hooks.lastGraphUpdate = undefined;
    hooks.sendGraphMessage({ type: 'setScope', scope: 'folder' });
    const folder = await waitFor('the folder graph', () => hooks.lastGraphUpdate);
    assert.equal(folder.scope, 'folder');
    assert.equal(folder.fileCount, 3);
    assert.deepEqual(folder.skipped.map((file) => [file.label, file.line]), [['nested/broken.feature', 1]]);
    const signedIn = folder.graph.nodes.filter((node) => node.step?.text === 'the customer is signed in');
    assert.equal(signedIn.length, 1, 'the shared first step merges across files');
    assert.equal(signedIn[0].locations.length, 2);

    hooks.lastGraphUpdate = undefined;
    hooks.sendGraphMessage({ type: 'setTagFilter', expression: '@shop and not @slow' });
    const filtered = await waitFor('the filtered graph', () => hooks.lastGraphUpdate);
    assert.deepEqual(filtered.graph.paths.map((p) => p.name).sort(), ['Choose express delivery', 'Pay by card', 'Pay with a voucher of <amount>']);
  },

  async 'refreshes a folder graph outside the workspace when a file changes on disk'(hooks) {
    const folder = vscode.Uri.file(fs.mkdtempSync(path.join(os.tmpdir(), 'fv-outside-')));
    const anchor = vscode.Uri.joinPath(folder, 'anchor.feature');
    const sibling = vscode.Uri.joinPath(folder, 'sibling.feature');
    const write = (uri, text) => vscode.workspace.fs.writeFile(uri, Buffer.from(text));
    try {
      await write(anchor, 'Feature: Anchor\n  Scenario: A\n    Given anchor\n');
      await write(sibling, 'Feature: Sibling\n  Scenario: B\n    Given original sibling\n');
      assert.equal(vscode.workspace.getWorkspaceFolder(anchor), undefined, 'the files must be outside the workspace');
      await vscode.window.showTextDocument(anchor, vscode.ViewColumn.One);
      await vscode.commands.executeCommand('featureView.openGraph', anchor);
      hooks.sendGraphMessage({ type: 'setTagFilter', expression: '' });
      hooks.sendGraphMessage({ type: 'setScope', scope: 'folder' });
      const steps = (update) => update.graph.nodes.map((node) => node.step?.text);
      await waitFor('the outside folder graph', () => {
        const update = hooks.lastGraphUpdate;
        return update?.scope === 'folder' && update.fileCount === 2 && steps(update).includes('original sibling');
      });

      await write(sibling, 'Feature: Sibling\n  Scenario: B\n    Given updated sibling\n');
      await waitFor('the graph to refresh from disk', () => hooks.lastGraphUpdate && steps(hooks.lastGraphUpdate).includes('updated sibling'));
    } finally {
      await vscode.commands.executeCommand('workbench.action.closeAllEditors');
      fs.rmSync(folder.fsPath, { recursive: true, force: true });
    }
  },
};

exports.run = async function run() {
  const extension = vscode.extensions.getExtension('jungsterh.feature-view');
  assert.ok(extension, 'extension not found');
  const hooks = await extension.activate();
  let failures = 0;
  for (const [name, test] of Object.entries(tests)) {
    try {
      await test(hooks);
      console.log(`  ✓ ${name}`);
    } catch (error) {
      failures++;
      console.error(`  ✗ ${name}\n    ${error && error.stack ? error.stack : error}`);
    }
  }
  if (failures > 0) throw new Error(`${failures} integration test(s) failed`);
};
