import * as vscode from 'vscode';

export function activate(context: vscode.ExtensionContext): void {
  context.subscriptions.push(
    vscode.commands.registerCommand('featureView.open', () => {
      void vscode.window.showInformationMessage(
        'FeatureView scaffold: Gherkin preview is not implemented yet.'
      );
    })
  );
}

export function deactivate(): void {}
