import * as vscode from 'vscode';
import { escapeHtml } from '../core/escape';

export interface ShellOptions {
  title: string;
  /** Bundled script name under out/webview, without extension. */
  script: 'preview' | 'graph';
  /** Stylesheets under media/. The first may get an id. */
  styles: Array<{ file: string; id?: string }>;
  body: string;
}

/** Webview roots: only the bundled scripts and our stylesheets can load. */
export function webviewResourceRoots(extensionUri: vscode.Uri): vscode.Uri[] {
  return [vscode.Uri.joinPath(extensionUri, 'out', 'webview'), vscode.Uri.joinPath(extensionUri, 'media')];
}

/**
 * HTML shell with a restrictive CSP: no inline script or style, scripts only
 * with a per-load nonce, resources only from the extension's own folders.
 */
export function webviewShell(webview: vscode.Webview, extensionUri: vscode.Uri, options: ShellOptions): string {
  const nonce = makeNonce();
  const csp = [
    "default-src 'none'",
    `style-src ${webview.cspSource}`,
    `font-src ${webview.cspSource}`,
    `img-src ${webview.cspSource}`,
    `script-src 'nonce-${nonce}'`,
  ].join('; ');
  const styles = options.styles
    .map(({ file, id }) => {
      const href = webview.asWebviewUri(vscode.Uri.joinPath(extensionUri, 'media', file));
      return `<link rel="stylesheet" href="${escapeHtml(href.toString())}"${id ? ` id="${escapeHtml(id)}"` : ''}>`;
    })
    .join('\n    ');
  const script = webview.asWebviewUri(vscode.Uri.joinPath(extensionUri, 'out', 'webview', `${options.script}.js`));
  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8">
    <meta http-equiv="Content-Security-Policy" content="${csp}">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    ${styles}
    <title>${escapeHtml(options.title)}</title>
  </head>
  <body>
    ${options.body}
    <script nonce="${nonce}" src="${escapeHtml(script.toString())}"></script>
  </body>
</html>`;
}

function makeNonce(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let nonce = '';
  for (let i = 0; i < 32; i++) {
    nonce += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return nonce;
}
