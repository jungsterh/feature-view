import * as vscode from 'vscode';

export function isFeatureUri(uri: vscode.Uri): boolean {
  return uri.path.toLowerCase().endsWith('.feature');
}

/** Current text: the open document (including unsaved edits) or the file on disk. */
export async function readFeatureText(uri: vscode.Uri): Promise<string> {
  const open = vscode.workspace.textDocuments.find((document) => document.uri.toString() === uri.toString());
  if (open) {
    return open.getText();
  }
  const bytes = await vscode.workspace.fs.readFile(uri);
  return new TextDecoder('utf-8').decode(bytes);
}

/** Open the source at a 1-based line, beside a webview rather than over it. */
export async function revealSource(uri: vscode.Uri, line: number): Promise<void> {
  const visible = vscode.window.visibleTextEditors.find((editor) => editor.document.uri.toString() === uri.toString());
  const document = await vscode.workspace.openTextDocument(uri);
  const target = Math.min(Math.max(line - 1, 0), Math.max(document.lineCount - 1, 0));
  const position = new vscode.Position(target, 0);
  const editor = await vscode.window.showTextDocument(document, {
    viewColumn: visible?.viewColumn ?? vscode.ViewColumn.Beside,
    selection: new vscode.Range(position, position),
    preserveFocus: false,
  });
  editor.revealRange(new vscode.Range(position, position), vscode.TextEditorRevealType.InCenterIfOutsideViewport);
}

/** Pick the feature file a command is about: an explicit URI, the active editor, or the given fallback. */
export function resolveFeatureUri(argument: unknown, fallback?: vscode.Uri): vscode.Uri | undefined {
  if (argument instanceof vscode.Uri && isFeatureUri(argument)) {
    return argument;
  }
  const active = vscode.window.activeTextEditor?.document.uri;
  if (active && isFeatureUri(active)) {
    return active;
  }
  return fallback;
}

export function debounce(action: () => void, delayMs: number): { (): void; dispose(): void } {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const run = () => {
    if (timer) {
      clearTimeout(timer);
    }
    timer = setTimeout(() => {
      timer = undefined;
      action();
    }, delayMs);
  };
  run.dispose = () => {
    if (timer) {
      clearTimeout(timer);
    }
  };
  return run;
}
