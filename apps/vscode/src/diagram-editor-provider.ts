// Follows Ariadne (https://github.com/GravionLabs/ariadne): apps/vscode/src/saga-editor-provider.ts
// at commit 58d8016414153d1d95d87b334252690f5e75b6d6.

import * as vscode from 'vscode';
import { EditorSession } from './editor-session';
import { openLinked } from './open-linked';
import { randomHex } from './random';
import { isShown } from './tabs';
import { VIEW_TYPE, type Views } from './views';
import { webviewHtml } from './webview-html';
import { isWritable } from './writable';

/** The custom editor of `*.uml.yaml`, `*.er.yaml`, `*.c4.yaml`, `*.mindmap.yaml`, `*.flow.yaml` and `*.dfd.yaml`: the document stays a text document, the webview shows it. */
export class DiagramEditorProvider implements vscode.CustomTextEditorProvider {
  private readonly webviewRoot: vscode.Uri;

  constructor(
    extensionUri: vscode.Uri,
    private readonly views: Views,
  ) {
    this.webviewRoot = vscode.Uri.joinPath(extensionUri, 'dist', 'webview');
  }

  async resolveCustomTextEditor(
    document: vscode.TextDocument,
    panel: vscode.WebviewPanel,
  ): Promise<void> {
    if (this.views.giveWay(document, panel)) return;
    const webview = panel.webview;
    webview.options = { enableScripts: true, localResourceRoots: [this.webviewRoot] };

    const writable = isWritable(document.uri.scheme, (scheme) =>
      vscode.workspace.fs.isWritableFileSystem(scheme),
    );
    const session = new EditorSession(
      {
        read: () => ({
          text: document.getText(),
          version: document.version,
          ...(writable ? {} : { readOnly: true as const }),
          ...(document.isUntitled ? {} : { file: document.uri.path.split('/').pop()! }),
        }),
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
        openLinked: (path) => openLinked(document, path, this.views),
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
    panel.onDidDispose(async () => {
      subscriptions.forEach((subscription) => subscription.dispose());
      // VS Code closes a diagram without asking when the change came too late for it to know. The
      // change is then applied here and the diagram shown again, unsaved.
      const applied = await session.close();
      // An untitled document stays dirty when it is closed with "Don't Save", which it must be. VS
      // Code knows that it has changes from the start, so it always asks.
      const unsaved = document.isDirty && !document.isUntitled;
      if ((applied || unsaved) && !isShown(document.uri)) {
        this.views.ask(document.uri);
        await vscode.commands.executeCommand('vscode.openWith', document.uri, VIEW_TYPE);
      }
    });

    // The listener is set before the page loads, so its first message is not missed.
    const index = await vscode.workspace.fs.readFile(
      vscode.Uri.joinPath(this.webviewRoot, 'index.html'),
    );
    webview.html = webviewHtml(new TextDecoder().decode(index), {
      cspSource: webview.cspSource,
      nonce: randomHex(16),
      baseUri: webview.asWebviewUri(this.webviewRoot).toString(),
    });
  }
}
