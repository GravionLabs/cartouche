import type { LoadParser } from '@gravionlabs/cartouche-code';
import type { PageFiles } from '@gravionlabs/cartouche-markdown/preview';
import * as vscode from 'vscode';
import { codeDiagramCommand } from './code-diagram-command';
import { DiagramEditorProvider } from './diagram-editor-provider';
import { exportCommand } from './export-command';
import { importCommands } from './import-command';
import { type MarkdownIt, umlPlugin } from './markdown-uml';
import { refreshPreviewOnChange } from './markdown-refresh';
import { newDiagramCommand } from './new-diagram';
import { createRasteriser } from './png';
import { createReport } from './untitled-diagram';
import { VIEW_TYPE, Views } from './views';
import { YamlProblems } from './yaml-problems';

/**
 * What the extension does, without Node; `files` reads the diagram files that a page links,
 * `loadParser` gives the parser that reads code.
 */
export function activate(
  context: vscode.ExtensionContext,
  files: PageFiles,
  loadParser: LoadParser,
) {
  const views = new Views();
  const rasterise = createRasteriser((file) =>
    vscode.workspace.fs.readFile(vscode.Uri.joinPath(context.extensionUri, 'dist', file)),
  );
  const report = createReport();
  context.subscriptions.push(
    views,
    report,
    new YamlProblems(),
    ...views.register(),
    vscode.commands.registerCommand('cartouche.newDiagram', (folder: unknown) =>
      newDiagramCommand(folder, views),
    ),
    codeDiagramCommand(views, loadParser, report),
    importCommands(views, report),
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
    extendMarkdownIt: (md: MarkdownIt) => umlPlugin(md, { files }),
  };
}
