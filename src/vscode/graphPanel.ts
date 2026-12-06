import * as vscode from 'vscode';
import { parseFeature, type ParsedFeature } from '../core/gherkin';
import type { BehaviorGraph } from '../core/graph';
import { pathAtLine } from '../core/link';
import type { SourceLocation } from '../core/model';
import { availableScopes, isInScope, scopeBases, scopeWatchPattern, type ScopeBases } from '../core/scope';
import { buildScopeGraph } from '../core/scopeGraph';
import { parseGraphMessage, type GraphHighlight, type GraphUpdate, type ScopeKind, type SkippedFile } from '../shared/protocol';
import { debounce, isFeatureUri, readFeatureText, revealSource } from './documents';
import { testHooks } from './testHooks';
import { webviewResourceRoots, webviewShell } from './webviewHtml';

export const GRAPH_VIEW_TYPE = 'featureView.graph';

const selectStep = new vscode.EventEmitter<SourceLocation[]>();
/** Fires with a step node's source locations when the user selects it in the graph. */
export const onDidSelectGraphStep = selectStep.event;

/** The single Behavior graph panel. It follows the anchor file it was opened for. */
export class GraphPanel implements vscode.Disposable {
  private static current: GraphPanel | undefined;

  /** Highlight the path of the scenario or example row at this line, or clear the highlight. */
  static highlightAt(uri: vscode.Uri, line: number): void {
    const panel = GraphPanel.current;
    if (!panel?.lastGraph) {
      return;
    }
    const message: GraphHighlight = { type: 'highlightPath', pathId: pathAtLine(panel.lastGraph, uri.toString(), line) ?? '' };
    testHooks.lastGraphHighlight = message.pathId;
    void panel.panel.webview.postMessage(message);
  }

  static show(extensionUri: vscode.Uri, anchor: vscode.Uri): void {
    if (GraphPanel.current) {
      GraphPanel.current.setAnchor(anchor);
      GraphPanel.current.panel.reveal(undefined, false);
      return;
    }
    GraphPanel.create(extensionUri, anchor, vscode.ViewColumn.Beside);
  }

  /**
   * Open the graph in a new group below the given column (the preview's),
   * keeping the editor focused. An open graph only switches to the anchor.
   */
  static async showBelow(extensionUri: vscode.Uri, anchor: vscode.Uri, column: vscode.ViewColumn): Promise<void> {
    const current = GraphPanel.current;
    if (current) {
      current.setAnchor(anchor);
      if (!current.panel.visible) {
        current.panel.reveal(current.panel.viewColumn, true);
      }
      return;
    }
    const editor = vscode.window.activeTextEditor;
    GraphPanel.create(extensionUri, anchor, column);
    await vscode.commands.executeCommand('workbench.action.moveEditorToBelowGroup');
    if (editor) {
      await vscode.window.showTextDocument(editor.document, { viewColumn: editor.viewColumn, preserveFocus: false });
    }
  }

  private static create(extensionUri: vscode.Uri, anchor: vscode.Uri, column: vscode.ViewColumn): void {
    const panel = vscode.window.createWebviewPanel(
      GRAPH_VIEW_TYPE,
      'Behavior Graph',
      { viewColumn: column, preserveFocus: false },
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: webviewResourceRoots(extensionUri),
      }
    );
    GraphPanel.current = new GraphPanel(panel, extensionUri, anchor);
  }

  private readonly disposables: vscode.Disposable[] = [];
  private readonly cache = new Map<string, ParsedFeature>();
  private readonly scheduleRebuild = debounce(() => void this.rebuild(), 300);
  private anchor: vscode.Uri;
  private bases: ScopeBases;
  private scope: ScopeKind = 'file';
  private tagExpression = '';
  private readonly expandedRowIds = new Set<string>();
  /** URIs of files in the last graph: the only ones a webview may ask to open. */
  private knownUris = new Set<string>();
  private lastGraph: BehaviorGraph | undefined;
  private rebuildGeneration = 0;
  /** Watches the scope when it lies outside every workspace folder; the workspace watcher misses it. */
  private scopeWatcher: vscode.Disposable | undefined;
  private scopeWatcherKey = '';

  private constructor(
    private readonly panel: vscode.WebviewPanel,
    extensionUri: vscode.Uri,
    anchor: vscode.Uri
  ) {
    this.anchor = anchor;
    this.bases = this.computeBases(anchor);
    panel.webview.html = webviewShell(panel.webview, extensionUri, {
      title: 'Behavior Graph',
      script: 'graph',
      // Cytoscape injects a <style> unless an element with this id exists; the
      // CSP forbids inline styles, so our stylesheet takes that id.
      styles: [{ file: 'base.css' }, { file: 'graph.css', id: '__________cytoscape_stylesheet' }],
      body: '<div id="app" class="fv-graph-app"></div>',
    });

    this.disposables.push(
      this.scheduleRebuild,
      panel.onDidDispose(() => this.dispose()),
      panel.webview.onDidReceiveMessage((raw) => this.onMessage(raw)),
      { dispose: () => (testHooks.sendGraphMessage = undefined) },
      vscode.workspace.onDidChangeTextDocument((event) => {
        if (isFeatureUri(event.document.uri) && this.inScope(event.document.uri)) {
          this.scheduleRebuild();
        }
      }),
      vscode.workspace.onDidCloseTextDocument((document) => {
        if (isFeatureUri(document.uri) && this.inScope(document.uri)) {
          this.scheduleRebuild();
        }
      }),
      vscode.workspace.onDidChangeWorkspaceFolders(() => {
        this.bases = this.computeBases(this.anchor);
        if (!availableScopes(this.bases).includes(this.scope)) {
          this.scope = 'folder';
        }
        this.scheduleRebuild();
      }),
      vscode.workspace.onDidChangeConfiguration((event) => {
        if (event.affectsConfiguration('featureView') || event.affectsConfiguration('files.exclude')) {
          this.scheduleRebuild();
        }
      })
    );
    testHooks.sendGraphMessage = (raw) => this.onMessage(raw);
    this.disposables.push(this.watch('**/*.feature'));
    this.disposables.push({ dispose: () => this.scopeWatcher?.dispose() });
    this.updateScopeWatcher();
  }

  private watch(pattern: vscode.GlobPattern): vscode.FileSystemWatcher {
    const watcher = vscode.workspace.createFileSystemWatcher(pattern);
    const onFileEvent = (uri: vscode.Uri) => {
      this.cache.delete(uri.toString());
      if (this.inScope(uri)) {
        this.scheduleRebuild();
      }
    };
    watcher.onDidCreate(onFileEvent);
    watcher.onDidChange(onFileEvent);
    watcher.onDidDelete(onFileEvent);
    return watcher;
  }

  /** Keep a watcher on the current scope when no workspace folder covers it. */
  private updateScopeWatcher(): void {
    const scoped = scopeWatchPattern(this.scope, this.bases);
    const key = scoped ? JSON.stringify([scoped.base, scoped.pattern]) : '';
    if (key === this.scopeWatcherKey) {
      return;
    }
    this.scopeWatcher?.dispose();
    this.scopeWatcher = scoped
      ? this.watch(new vscode.RelativePattern(vscode.Uri.parse(scoped.base, true), scoped.pattern))
      : undefined;
    this.scopeWatcherKey = key;
  }

  private setAnchor(anchor: vscode.Uri): void {
    if (anchor.toString() === this.anchor.toString()) {
      return;
    }
    this.anchor = anchor;
    this.bases = this.computeBases(anchor);
    if (!availableScopes(this.bases).includes(this.scope)) {
      this.scope = 'folder';
    }
    void this.rebuild();
  }

  private computeBases(anchor: vscode.Uri): ScopeBases {
    const roots = (vscode.workspace.workspaceFolders ?? []).map((folder) => folder.uri.toString());
    return scopeBases(anchor.toString(), roots);
  }

  private inScope(uri: vscode.Uri): boolean {
    return isInScope(uri.toString(), this.scope, this.bases);
  }

  private onMessage(raw: unknown): void {
    const message = parseGraphMessage(raw);
    if (!message) {
      return;
    }
    switch (message.type) {
      case 'ready':
        void this.rebuild();
        break;
      case 'reveal':
        // Only files that are part of the current graph can be opened.
        if (this.knownUris.has(message.uri)) {
          void revealSource(vscode.Uri.parse(message.uri, true), message.line);
        }
        break;
      case 'setScope':
        if (availableScopes(this.bases).includes(message.scope) && message.scope !== this.scope) {
          this.scope = message.scope;
          void this.rebuild();
        }
        break;
      case 'setTagFilter':
        if (message.expression !== this.tagExpression) {
          this.tagExpression = message.expression;
          void this.rebuild();
        }
        break;
      case 'toggleRow':
        if (this.expandedRowIds.has(message.pathId)) {
          this.expandedRowIds.delete(message.pathId);
        } else {
          this.expandedRowIds.add(message.pathId);
        }
        void this.rebuild();
        break;
      case 'selectNode': {
        const node = this.lastGraph?.nodes.find((candidate) => candidate.id === message.nodeId);
        if (node && node.locations.length > 0) {
          selectStep.fire(node.locations);
        }
        break;
      }
    }
  }

  private async scopeFiles(maxFiles: number): Promise<vscode.Uri[]> {
    switch (this.scope) {
      case 'file':
        return [this.anchor];
      case 'folder':
      case 'workspace': {
        const base = this.scope === 'folder' ? this.bases.folder : this.bases.workspace;
        if (!base) {
          return [this.anchor];
        }
        // findFiles applies the user's files.exclude settings.
        const found = await vscode.workspace.findFiles(
          new vscode.RelativePattern(vscode.Uri.parse(base, true), '**/*.feature'),
          undefined,
          maxFiles
        );
        return found;
      }
    }
  }

  private async rebuild(): Promise<void> {
    const generation = ++this.rebuildGeneration;
    this.updateScopeWatcher();
    const config = vscode.workspace.getConfiguration('featureView.graph');
    const maxFiles = config.get<number>('maxFiles', 2000);
    const maxNodes = config.get<number>('maxVisibleNodes', 250);

    const uris = await this.scopeFiles(maxFiles);
    const parsed: ParsedFeature[] = [];
    const unreadable: SkippedFile[] = [];
    for (const uri of uris) {
      const key = uri.toString();
      try {
        const text = await readFeatureText(uri);
        const cached = this.cache.get(key);
        if (cached && cached.source === text) {
          parsed.push(cached);
        } else {
          const result = parseFeature(text, key);
          this.cache.set(key, result);
          parsed.push(result);
        }
      } catch {
        unreadable.push({ uri: key, label: vscode.workspace.asRelativePath(uri), message: 'The file could not be read.' });
      }
    }
    if (generation !== this.rebuildGeneration) {
      return; // A newer rebuild started while files were being read.
    }

    const result = buildScopeGraph(parsed, { tagExpression: this.tagExpression, expandedRowIds: this.expandedRowIds });
    const fileLabels: Record<string, string> = {};
    for (const file of parsed) {
      fileLabels[file.uri] = vscode.workspace.asRelativePath(vscode.Uri.parse(file.uri, true));
    }
    this.knownUris = new Set(parsed.map((file) => file.uri));

    const skipped: SkippedFile[] = [
      ...result.skipped.map((entry) => ({
        uri: entry.uri,
        label: fileLabels[entry.uri] ?? entry.uri,
        message: entry.issue.message,
        ...(entry.issue.location ? { line: entry.issue.location.line } : {}),
      })),
      ...unreadable,
    ];
    if (uris.length >= maxFiles && this.scope !== 'file') {
      skipped.push({
        uri: '',
        label: `Only the first ${maxFiles} files are included`,
        message: 'Raise featureView.graph.maxFiles or choose a narrower scope.',
      });
    }

    const update: GraphUpdate = {
      type: 'graph',
      graph: result.graph,
      scope: this.scope,
      availableScopes: availableScopes(this.bases),
      scopeLabel: this.scopeLabel(),
      fileCount: parsed.length,
      tagExpression: this.tagExpression,
      ...(result.tagError ? { tagError: result.tagError } : {}),
      skipped,
      maxNodes,
      fileLabels,
    };
    this.lastGraph = result.graph;
    testHooks.lastGraphUpdate = update;
    void this.panel.webview.postMessage(update);
  }

  private scopeLabel(): string {
    const relative = (uri: string) => vscode.workspace.asRelativePath(vscode.Uri.parse(uri, true));
    switch (this.scope) {
      case 'file':
        return relative(this.bases.file);
      case 'folder': {
        // asRelativePath returns an absolute path for a workspace root itself.
        const root = vscode.workspace.workspaceFolders?.find((folder) => folder.uri.toString() === this.bases.folder);
        return root ? `${root.name}/` : `${relative(this.bases.folder)}/`;
      }
      case 'workspace': {
        const folder = this.bases.workspace
          ? vscode.workspace.getWorkspaceFolder(vscode.Uri.parse(this.bases.workspace, true))
          : undefined;
        return folder ? `Workspace folder ${folder.name}` : 'Workspace';
      }
    }
  }

  dispose(): void {
    if (GraphPanel.current === this) {
      GraphPanel.current = undefined;
    }
    for (const disposable of this.disposables.splice(0)) {
      disposable.dispose();
    }
  }
}
