import { join } from 'node:path';
import * as vscode from 'vscode';
import { codeDiagramCommand } from './code-diagram-command';
import { DiagramEditorProvider } from './diagram-editor-provider';
import { exportCommand } from './export-command';
import { type MarkdownIt, umlPlugin } from './markdown-uml';
import { refreshPreviewOnChange } from './markdown-refresh';
import { newDiagramCommand } from './new-diagram';
import { createRasteriser } from './png';
import { VIEW_TYPE, Views } from './views';
import { YamlProblems } from './yaml-problems';

export function activate(context: vscode.ExtensionContext) {
  const views = new Views();
  const rasterise = createRasteriser(join(context.extensionUri.fsPath, 'dist'));
  context.subscriptions.push(
    views,
    new YamlProblems(),
    ...views.register(),
    vscode.commands.registerCommand('cartouche.newDiagram', (folder: unknown) =>
      newDiagramCommand(folder, views),
    ),
    codeDiagramCommand(views),
    vscode.commands.registerCommand('cartouche.export', (uri: unknown) =>
      exportCommand(uri, rasterise),
    ),
    vscode.window.registerCustomEditorProvider(
      VIEW_TYPE,
      new DiagramEditorProvider(context.extensionUri, views),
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
