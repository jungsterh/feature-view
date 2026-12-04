import * as vscode from 'vscode';
import { resolveFeatureUri, revealSource } from './vscode/documents';
import { GraphPanel, onDidSelectGraphStep } from './vscode/graphPanel';
import { PreviewManager } from './vscode/previewManager';
import { testHooks, type FeatureViewTestHooks } from './vscode/testHooks';

export function activate(context: vscode.ExtensionContext): FeatureViewTestHooks {
  const previews = new PreviewManager(context.extensionUri);
  context.subscriptions.push(
    previews,
    // Link the views: a step selected in the graph shows in the preview; a
    // scenario selected in the preview highlights its path in the graph.
    onDidSelectGraphStep((locations) => previews.showStep(locations)),
    previews.onDidSelectLine(({ uri, line }) => GraphPanel.highlightAt(uri, line))
  );

  const requireFeature = (argument: unknown): vscode.Uri | undefined => {
    const uri = resolveFeatureUri(argument, previews.activeUri);
    if (!uri) {
      void vscode.window.showInformationMessage('FeatureView: open a .feature file first.');
    }
    return uri;
  };

  context.subscriptions.push(
    vscode.commands.registerCommand('featureView.openPreview', (argument: unknown) => {
      const uri = requireFeature(argument);
      if (uri) {
        previews.open(uri, false);
      }
    }),
    // Preview beside the editor, with the linked behavior graph below it.
    vscode.commands.registerCommand('featureView.openPreviewToSide', async (argument: unknown) => {
      const uri = requireFeature(argument);
      if (uri) {
        const column = previews.open(uri, true);
        await GraphPanel.showBelow(context.extensionUri, uri, column);
      }
    }),
    vscode.commands.registerCommand('featureView.openLockedPreviewToSide', (argument: unknown) => {
      const uri = requireFeature(argument);
      if (uri) {
        previews.open(uri, true, true);
      }
    }),
    vscode.commands.registerCommand('featureView.togglePreviewLock', () => previews.toggleLock()),
    vscode.commands.registerCommand('featureView.showSource', () => {
      const uri = previews.activeUri;
      if (uri) {
        void revealSource(uri, 1);
      }
    }),
    vscode.commands.registerCommand('featureView.openGraph', (argument: unknown) => {
      const uri = requireFeature(argument);
      if (uri) {
        GraphPanel.show(context.extensionUri, uri);
      }
    })
  );
  return testHooks;
}

export function deactivate(): void {}
