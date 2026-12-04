import * as vscode from 'vscode';
import { parseFeature } from '../core/gherkin';
import { renderPreviewBody } from '../core/previewHtml';
import { previewLocation } from '../core/link';
import type { SourceLocation } from '../core/model';
import { parsePreviewMessage, type PreviewHighlight, type PreviewUpdate } from '../shared/protocol';
import { debounce, isFeatureUri, readFeatureText, revealSource } from './documents';
import { testHooks } from './testHooks';
import { webviewResourceRoots, webviewShell } from './webviewHtml';

export const PREVIEW_VIEW_TYPE = 'featureView.preview';

/**
 * Read-only previews that behave like Markdown preview: one dynamic preview
 * follows the active .feature editor; a locked preview stays on its file.
 */
export class PreviewManager implements vscode.Disposable {
  private dynamicPreview: FeaturePreview | undefined;
  private readonly lockedPreviews = new Set<FeaturePreview>();
  private activePreview: FeaturePreview | undefined;
  private readonly selectLine = new vscode.EventEmitter<{ uri: vscode.Uri; line: number }>();
  /** Fires when the user moves to a section of a preview. */
  readonly onDidSelectLine = this.selectLine.event;
  private readonly disposables: vscode.Disposable[] = [this.selectLine];

  constructor(private readonly extensionUri: vscode.Uri) {
    this.disposables.push(
      vscode.window.onDidChangeActiveTextEditor((editor) => {
        const uri = editor?.document.uri;
        if (uri && isFeatureUri(uri)) {
          this.dynamicPreview?.show(uri);
        }
      })
    );
  }

  /** Opens or reveals a preview; returns the column it is in. */
  open(uri: vscode.Uri, toSide: boolean, locked = false): vscode.ViewColumn {
    const editorColumn = vscode.window.activeTextEditor?.viewColumn ?? vscode.ViewColumn.Active;
    const column = toSide ? vscode.ViewColumn.Beside : editorColumn;

    if (locked) {
      const existing = [...this.lockedPreviews].find((preview) => preview.uri.toString() === uri.toString());
      if (existing) {
        existing.panel.reveal(existing.panel.viewColumn ?? column, toSide);
        return existing.panel.viewColumn ?? column;
      }
      const preview = this.create(uri, column, toSide, true);
      this.lockedPreviews.add(preview);
      return preview.panel.viewColumn ?? column;
    }

    const dynamic = this.dynamicPreview;
    if (dynamic) {
      dynamic.show(uri);
      // To the side: keep the preview in its own group if it is already beside the editor.
      const target = toSide && dynamic.panel.viewColumn !== undefined && dynamic.panel.viewColumn !== editorColumn ? dynamic.panel.viewColumn : column;
      dynamic.panel.reveal(target, toSide);
      return dynamic.panel.viewColumn ?? target;
    }
    this.dynamicPreview = this.create(uri, column, toSide, false);
    return this.dynamicPreview.panel.viewColumn ?? (toSide ? editorColumn + 1 : editorColumn);
  }

  /**
   * Show a graph step in the preview: in a preview that already shows one of
   * its files, otherwise in the dynamic preview. Opens no new preview.
   */
  showStep(locations: SourceLocation[]): void {
    const previews = [...(this.dynamicPreview ? [this.dynamicPreview] : []), ...this.lockedPreviews];
    const location = previewLocation(
      locations,
      previews.map((preview) => preview.uri.toString())
    );
    if (!location) {
      return;
    }
    const showing = previews.find((preview) => preview.uri.toString() === location.uri);
    if (showing) {
      showing.highlight(location.line);
    } else {
      this.dynamicPreview?.show(vscode.Uri.parse(location.uri, true), location.line);
    }
  }

  /** Lock the focused preview to its file, or unlock it so it follows the active editor. */
  toggleLock(): void {
    const preview = this.activePreview;
    if (!preview) {
      return;
    }
    if (preview.locked) {
      // Only one preview follows the editor; the one being unlocked replaces it.
      if (this.dynamicPreview && this.dynamicPreview !== preview) {
        this.dynamicPreview.panel.dispose();
      }
      this.lockedPreviews.delete(preview);
      this.dynamicPreview = preview;
      preview.setLocked(false);
      const active = vscode.window.activeTextEditor?.document.uri;
      if (active && isFeatureUri(active)) {
        preview.show(active);
      }
    } else {
      this.dynamicPreview = undefined;
      this.lockedPreviews.add(preview);
      preview.setLocked(true);
    }
  }

  /** The file of the focused preview, if a preview has focus. */
  get activeUri(): vscode.Uri | undefined {
    return this.activePreview?.uri;
  }

  private create(uri: vscode.Uri, column: vscode.ViewColumn, preserveFocus: boolean, locked: boolean): FeaturePreview {
    const panel = vscode.window.createWebviewPanel(
      PREVIEW_VIEW_TYPE,
      previewTitle(uri, locked),
      { viewColumn: column, preserveFocus },
      {
        enableScripts: true,
        enableFindWidget: true,
        retainContextWhenHidden: false,
        localResourceRoots: webviewResourceRoots(this.extensionUri),
      }
    );
    const preview = new FeaturePreview(panel, uri, locked, this.extensionUri, (line) => this.selectLine.fire({ uri: preview.uri, line }));
    if (!locked) {
      testHooks.sendPreviewMessage = (raw) => preview.receive(raw);
    }
    panel.onDidChangeViewState(() => {
      if (panel.active) {
        this.activePreview = preview;
      } else if (this.activePreview === preview) {
        this.activePreview = undefined;
      }
    });
    panel.onDidDispose(() => {
      if (this.dynamicPreview === preview) {
        this.dynamicPreview = undefined;
      }
      this.lockedPreviews.delete(preview);
      if (this.activePreview === preview) {
        this.activePreview = undefined;
      }
      preview.dispose();
    });
    this.activePreview = preview;
    return preview;
  }

  dispose(): void {
    this.dynamicPreview?.panel.dispose();
    for (const preview of [...this.lockedPreviews]) {
      preview.panel.dispose();
    }
    for (const disposable of this.disposables) {
      disposable.dispose();
    }
  }
}

class FeaturePreview implements vscode.Disposable {
  private readonly disposables: vscode.Disposable[] = [];
  private readonly scheduleUpdate = debounce(() => void this.update(), 150);
  private watcher: vscode.Disposable | undefined;
  private pendingHighlight: number | undefined;

  constructor(
    readonly panel: vscode.WebviewPanel,
    private currentUri: vscode.Uri,
    private isLocked: boolean,
    extensionUri: vscode.Uri,
    private readonly onSelect: (line: number) => void
  ) {
    panel.webview.html = webviewShell(panel.webview, extensionUri, {
      title: 'FeatureView preview',
      script: 'preview',
      styles: [{ file: 'base.css' }, { file: 'preview.css' }],
      body: '<main id="preview" class="fv-preview" aria-live="polite"><p class="fv-empty">Loading…</p></main>',
    });

    const isMine = (uri: vscode.Uri) => uri.toString() === this.currentUri.toString();
    this.disposables.push(
      this.scheduleUpdate,
      panel.webview.onDidReceiveMessage((raw) => this.receive(raw)),
      vscode.workspace.onDidChangeTextDocument((event) => {
        if (isMine(event.document.uri)) {
          this.scheduleUpdate();
        }
      }),
      // Closing an editor with unsaved edits reverts to the file on disk.
      vscode.workspace.onDidCloseTextDocument((document) => {
        if (isMine(document.uri)) {
          this.scheduleUpdate();
        }
      })
    );
    this.watch();
  }

  get uri(): vscode.Uri {
    return this.currentUri;
  }

  get locked(): boolean {
    return this.isLocked;
  }

  /** Switch to another file (a dynamic preview following the editor), optionally highlighting a line. */
  show(uri: vscode.Uri, highlightLine?: number): void {
    if (this.isLocked || uri.toString() === this.currentUri.toString()) {
      if (highlightLine !== undefined && uri.toString() === this.currentUri.toString()) {
        this.highlight(highlightLine);
      }
      return;
    }
    this.currentUri = uri;
    this.pendingHighlight = highlightLine;
    this.panel.title = previewTitle(uri, this.isLocked);
    this.watch();
    void this.update();
  }

  highlight(line: number): void {
    const message: PreviewHighlight = { type: 'highlight', line };
    testHooks.lastPreviewHighlight = line;
    void this.panel.webview.postMessage(message);
  }

  setLocked(locked: boolean): void {
    this.isLocked = locked;
    this.panel.title = previewTitle(this.currentUri, locked);
  }

  private watch(): void {
    this.watcher?.dispose();
    this.watcher = undefined;
    const uri = this.currentUri;
    if (uri.scheme === 'file') {
      const folder = vscode.Uri.joinPath(uri, '..');
      const name = uri.path.slice(uri.path.lastIndexOf('/') + 1);
      const watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(folder, name));
      watcher.onDidChange(() => this.scheduleUpdate());
      watcher.onDidCreate(() => this.scheduleUpdate());
      watcher.onDidDelete(() => this.scheduleUpdate());
      this.watcher = watcher;
    }
  }

  receive(raw: unknown): void {
    const message = parsePreviewMessage(raw);
    if (!message) {
      return;
    }
    if (message.type === 'ready') {
      void this.update();
    } else if (message.type === 'reveal') {
      void revealSource(this.currentUri, message.line);
    } else if (message.type === 'select') {
      this.onSelect(message.line);
    }
  }

  private async update(): Promise<void> {
    const uri = this.currentUri;
    let html: string;
    try {
      const text = await readFeatureText(uri);
      html = renderPreviewBody(parseFeature(text, uri.toString()));
    } catch {
      html = '<div class="fv-errors" role="alert"><h2>This file could not be read</h2><p>It may have been deleted or moved.</p></div>';
    }
    if (uri.toString() !== this.currentUri.toString()) {
      return; // switched to another file while reading
    }
    const highlightLine = this.pendingHighlight;
    this.pendingHighlight = undefined;
    const update: PreviewUpdate = { type: 'update', html, document: uri.toString(), ...(highlightLine ? { highlightLine } : {}) };
    if (highlightLine) {
      testHooks.lastPreviewHighlight = highlightLine;
    }
    testHooks.lastPreviewHtml = html;
    testHooks.lastPreviewUri = uri.toString();
    void this.panel.webview.postMessage(update);
  }

  dispose(): void {
    this.watcher?.dispose();
    for (const disposable of this.disposables) {
      disposable.dispose();
    }
  }
}

/** Markdown preview's convention: "[Preview] name" when locked. */
export function previewTitle(uri: vscode.Uri, locked: boolean): string {
  const name = uri.path.slice(uri.path.lastIndexOf('/') + 1);
  return locked ? `[Preview] ${name}` : `Preview ${name}`;
}
