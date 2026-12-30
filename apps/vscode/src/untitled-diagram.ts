// What the commands that make a diagram of other files share: the new, unsaved document beside them
// and the output "Cartouche", which lists what is missing from it.

import * as vscode from 'vscode';
import { VIEW_TYPE, type Views } from './views';

/** A path as the messages show it: of the disk where there is one, else the whole address. */
export const pathOf = (uri: vscode.Uri): string =>
  uri.scheme === 'file' ? uri.fsPath : uri.toString();

/** The output channel "Cartouche", which is made when there is something to list. */
export interface Report extends vscode.Disposable {
  /** Shows these lines in place of what was listed before. */
  list(lines: readonly string[]): void;
}

export function createReport(): Report {
  let channel: vscode.OutputChannel | undefined;
  return {
    list(lines) {
      channel ??= vscode.window.createOutputChannel('Cartouche');
      channel.clear();
      channel.appendLine(lines.join('\n'));
      channel.show(true);
    },
    dispose: () => channel?.dispose(),
  };
}

/**
 * Opens an untitled `<name><ending>` in `folder` with the text, as a diagram. Saving it writes it
 * there without a question, so a name that a file or an open document has gets a number.
 */
export async function openUntitled(
  folder: vscode.Uri,
  name: string,
  ending: string,
  yaml: string,
  views: Views,
): Promise<void> {
  for (let number = 1; ; number++) {
    const file = vscode.Uri.joinPath(folder, `${name}${number === 1 ? '' : `-${number}`}${ending}`);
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
