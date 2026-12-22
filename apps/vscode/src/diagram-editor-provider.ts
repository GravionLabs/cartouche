// Follows Ariadne (https://github.com/GravionLabs/ariadne): apps/vscode/src/saga-editor-provider.ts
// at commit 58d8016414153d1d95d87b334252690f5e75b6d6.

import { randomBytes } from 'node:crypto';
import * as vscode from 'vscode';
import { EditorSession } from './editor-session';
import { webviewHtml } from './webview-html';

export const VIEW_TYPE = 'cartouche.diagram';

/** The custom editor of `*.uml.yaml`: the document stays a text document, the webview shows it. */
export class DiagramEditorProvider implements vscode.CustomTextEditorProvider {
  private readonly webviewRoot: vscode.Uri;

  constructor(extensionUri: vscode.Uri) {
    this.webviewRoot = vscode.Uri.joinPath(extensionUri, 'dist', 'webview');
  }

  async resolveCustomTextEditor(
    document: vscode.TextDocument,
    panel: vscode.WebviewPanel,
  ): Promise<void> {
    const webview = panel.webview;
    webview.options = { enableScripts: true, localResourceRoots: [this.webviewRoot] };

    const session = new EditorSession(
      {
        read: () => ({ text: document.getText(), version: document.version }),
        // VS Code refuses the edit if the document changes before it is applied, as the extension
        // host sends the version it knows along. One edit is one undo step.
        replace: (text) => {
          const edit = new vscode.WorkspaceEdit();
          const whole = new vscode.Range(
            new vscode.Position(0, 0),
            document.positionAt(document.getText().length),
          );
          edit.replace(document.uri, whole, text);
          return vscode.workspace.applyEdit(edit);
        },
      },
      {
        post: (message) => {
          // A closed webview takes no messages; what it asked for is done all the same.
          webview.postMessage(message).then(undefined, (error: unknown) => console.warn(error));
        },
        confirm: async ({ title, message, answers }) => {
          const chosen = await vscode.window.showInformationMessage(
            title,
            { modal: true, detail: message },
            ...answers.map(({ id, label }) => ({ title: label, id })),
          );
          return chosen?.id ?? null;
        },
        copy: (text) => vscode.env.clipboard.writeText(text),
      },
    );

    const subscriptions = [
      webview.onDidReceiveMessage((data) => session.receive(data)),
      vscode.workspace.onDidChangeTextDocument((event) => {
        // Without content changes only the unsaved state changed.
        if (event.document === document && event.contentChanges.length > 0) {
          session.documentChanged();
        }
      }),
    ];
    panel.onDidDispose(() => subscriptions.forEach((subscription) => subscription.dispose()));

    // The listener is set before the page loads, so its first message is not missed.
    const index = await vscode.workspace.fs.readFile(
      vscode.Uri.joinPath(this.webviewRoot, 'index.html'),
    );
    webview.html = webviewHtml(new TextDecoder().decode(index), {
      cspSource: webview.cspSource,
      nonce: randomBytes(16).toString('base64url'),
      baseUri: webview.asWebviewUri(this.webviewRoot).toString(),
    });
  }
}
