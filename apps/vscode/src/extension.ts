import * as vscode from 'vscode';
import { DiagramEditorProvider, VIEW_TYPE } from './diagram-editor-provider';
import { type MarkdownIt, umlPlugin } from './markdown-uml';
import { refreshPreviewOnChange } from './markdown-refresh';

export function activate(context: vscode.ExtensionContext) {
  context.subscriptions.push(
    vscode.window.registerCustomEditorProvider(
      VIEW_TYPE,
      new DiagramEditorProvider(context.extensionUri),
      // A hidden tab keeps its webview, with selection, zoom and what was not sent yet.
      { webviewOptions: { retainContextWhenHidden: true } },
    ),
    refreshPreviewOnChange(),
  );
  return {
    /** The hook of the Markdown preview of VS Code (`markdown.markdownItPlugins`). */
    extendMarkdownIt: (md: MarkdownIt) =>
      umlPlugin(md, {
        folders: () =>
          (vscode.workspace.workspaceFolders ?? [])
            .filter(({ uri }) => uri.scheme === 'file')
            .map(({ uri }) => uri.fsPath),
      }),
  };
}
