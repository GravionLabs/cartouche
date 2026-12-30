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
import { openUntitled, pathOf, type Report } from './untitled-diagram';
import type { Views } from './views';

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

/** The command; its warnings go to `report`. */
export function codeDiagramCommand(
  views: Views,
  loadParser: LoadParser,
  report: Report,
): vscode.Disposable {
  return vscode.commands.registerCommand(
    'cartouche.classDiagramFromCode',
    async (clicked: unknown, selected: unknown) => {
      try {
        const uris = await chosen(clicked, selected);
        if (uris.length === 0) return;
        const selection = await Promise.all(uris.map(describe));
        const result = await read(selection, loadParser);
        if (!result) return;
        if (result.warnings.length > 0) {
          report.list(result.warnings);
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
        await openUntitled(folder, result.name, '.uml.yaml', result.yaml, views);
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        void vscode.window.showErrorMessage(`Could not make the class diagram: ${reason}`);
      }
    },
  );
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
