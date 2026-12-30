// "Class Diagram from Code…": reads the chosen C# code and opens its class diagram as a new, unsaved
// document. It reads through `vscode.workspace.fs`, so it works in a virtual workspace too.

import type { LoadParser } from '@gravionlabs/cartouche-code';
import * as vscode from 'vscode';
import {
  type CodeDiagram,
  type CodeFiles,
  diagramFromSelection,
  type Selected,
} from './code-diagram';
import { VIEW_TYPE, type Views } from './views';

/** A path as the warnings show it: of the disk where there is one, else the whole address. */
const pathOf = (uri: vscode.Uri): string => (uri.scheme === 'file' ? uri.fsPath : uri.toString());

/** Back from {@link pathOf}. A drive letter is no scheme. */
const uriOf = (path: string): vscode.Uri =>
  /^[a-z][a-z0-9+.-]+:/i.test(path) ? vscode.Uri.parse(path, true) : vscode.Uri.file(path);

const files: CodeFiles = {
  async list(folder) {
    const parent = uriOf(folder);
    const entries = await vscode.workspace.fs.readDirectory(parent);
    return entries.flatMap(([name, type]) => {
      const symbolicLink = (type & vscode.FileType.SymbolicLink) !== 0;
      const directory = (type & vscode.FileType.Directory) !== 0;
      // A pipe, a socket and the like have nothing to read.
      if (!symbolicLink && !directory && (type & vscode.FileType.File) === 0) return [];
      const path = pathOf(vscode.Uri.joinPath(parent, name));
      return [{ name, path, directory, symbolicLink }];
    });
  },
  read: async (path) => vscode.workspace.fs.readFile(uriOf(path)),
};

/** The command, with the output channel of its warnings, which is made when there is one. */
export function codeDiagramCommand(views: Views, loadParser: LoadParser): vscode.Disposable {
  let channel: vscode.OutputChannel | undefined;
  const command = vscode.commands.registerCommand(
    'cartouche.classDiagramFromCode',
    async (clicked: unknown, selected: unknown) => {
      try {
        const uris = await chosen(clicked, selected);
        if (uris.length === 0) return;
        const selection = await Promise.all(uris.map(describe));
        const result = await read(selection, loadParser);
        if (!result) return;
        if (result.warnings.length > 0) {
          channel ??= vscode.window.createOutputChannel('Cartouche');
          channel.clear();
          channel.appendLine(result.warnings.join('\n'));
          channel.show(true);
          const count = result.warnings.length;
          void vscode.window.showWarningMessage(
            `Reading the code gave ${count} ${count === 1 ? 'warning' : 'warnings'}, listed in the output "Cartouche".`,
          );
        }
        if (result.yaml === undefined) {
          void vscode.window.showInformationMessage(result.problem);
          return;
        }
        // Beside the code: in the chosen folder, or in that of the first file.
        const folder = selection[0]!.directory ? uris[0]! : vscode.Uri.joinPath(uris[0]!, '..');
        await open(folder, result.name, result.yaml, views);
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        void vscode.window.showErrorMessage(`Could not make the class diagram: ${reason}`);
      }
    },
  );
  return vscode.Disposable.from(command, { dispose: () => channel?.dispose() });
}

/** What the Explorer gives, or the folder that is asked for when called from the command palette. */
async function chosen(clicked: unknown, selected: unknown): Promise<readonly vscode.Uri[]> {
  if (Array.isArray(selected) && selected.length > 0) return selected as vscode.Uri[];
  if (clicked instanceof vscode.Uri) return [clicked];
  const picked = await vscode.window.showOpenDialog({
    canSelectFiles: false,
    canSelectFolders: true,
    canSelectMany: false,
    defaultUri: vscode.workspace.workspaceFolders?.[0]?.uri,
    openLabel: 'Read C# Code',
    title: 'Folder with C# code',
  });
  return picked ?? [];
}

async function describe(uri: vscode.Uri): Promise<Selected> {
  const { type } = await vscode.workspace.fs.stat(uri);
  return {
    path: pathOf(uri),
    name: uri.path.replace(/\/+$/, '').split('/').pop() ?? '',
    directory: (type & vscode.FileType.Directory) !== 0,
  };
}

/** Reads with a notification that can cancel it; `undefined` when it was cancelled. */
function read(
  selection: readonly Selected[],
  loadParser: LoadParser,
): Thenable<CodeDiagram | undefined> {
  return vscode.window.withProgress(
    {
      location: vscode.ProgressLocation.Notification,
      title: 'Reading C# code…',
      cancellable: true,
    },
    async (_progress, token) => {
      const cancelled = new Error('cancelled');
      const checkpoint = async () => {
        // Parsing blocks: only now does a click on "Cancel" arrive.
        await new Promise((resolve) => setTimeout(resolve));
        if (token.isCancellationRequested) throw cancelled;
      };
      try {
        return await diagramFromSelection(selection, files, loadParser, checkpoint);
      } catch (error) {
        if (error === cancelled) return undefined;
        throw error;
      }
    },
  );
}

/**
 * Opens an untitled `<name>.uml.yaml` in `folder` with the text, as a diagram. Saving it writes it
 * there without a question, so a name that a file or an open document has gets a number.
 */
async function open(folder: vscode.Uri, name: string, yaml: string, views: Views): Promise<void> {
  for (let number = 1; ; number++) {
    const file = vscode.Uri.joinPath(folder, `${name}${number === 1 ? '' : `-${number}`}.uml.yaml`);
    const untitled = file.with({ scheme: 'untitled' });
    const taken =
      vscode.workspace.textDocuments.some(({ uri }) => uri.toString() === untitled.toString()) ||
      (await vscode.workspace.fs.stat(file).then(
        () => true,
        () => false,
      ));
    if (taken) continue;
    await vscode.workspace.openTextDocument(untitled);
    const edit = new vscode.WorkspaceEdit();
    edit.insert(untitled, new vscode.Position(0, 0), yaml);
    if (!(await vscode.workspace.applyEdit(edit))) throw new Error('The text could not be written');
    views.ask(untitled);
    await vscode.commands.executeCommand('vscode.openWith', untitled, VIEW_TYPE);
    return;
  }
}
