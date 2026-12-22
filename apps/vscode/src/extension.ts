import * as vscode from 'vscode';
import { DiagramEditorProvider, VIEW_TYPE } from './diagram-editor-provider';

export function activate(context: vscode.ExtensionContext): void {
  context.subscriptions.push(
    vscode.window.registerCustomEditorProvider(
      VIEW_TYPE,
      new DiagramEditorProvider(context.extensionUri),
      // A hidden tab keeps its webview, with selection, zoom and what was not sent yet.
      { webviewOptions: { retainContextWhenHidden: true } },
    ),
  );
}
