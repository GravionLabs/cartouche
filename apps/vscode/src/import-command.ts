// Importing files of other tools: a command per format, "Import Diagram…", which asks for the format,
// and "Import as Diagram" of the Explorer. Each file is read through `vscode.workspace.fs`, so it
// works in a virtual workspace too, and opens as a new, unsaved document beside it.

import { LANGUAGES } from '@gravionlabs/cartouche-code';
import * as vscode from 'vscode';
import { dialogExtensions, type ImportFormat, importFile, importFormats } from './import-file';
import { openUntitled, pathOf, type Report } from './untitled-diagram';
import type { Views } from './views';

export function importCommands(views: Views, report: Report): vscode.Disposable {
  const formats = importFormats();

  /** Imports the files one after another; one that fails does not stop the others. */
  const importAll = async (uris: readonly vscode.Uri[], format?: ImportFormat) => {
    const warnings: string[] = [];
    for (const uri of uris) {
      const path = pathOf(uri);
      try {
        const content = new TextDecoder().decode(await vscode.workspace.fs.readFile(uri));
        const name = uri.path.split('/').pop() ?? '';
        const result = await importFile(path, name, content, format);
        if (result.yaml === undefined) {
          void vscode.window.showErrorMessage(result.problem);
          continue;
        }
        const folder = vscode.Uri.joinPath(uri, '..');
        await openUntitled(folder, result.name, result.ending, result.yaml, views);
        warnings.push(...result.notes.map((note) => `${path}: ${note}`));
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        void vscode.window.showErrorMessage(`Could not import ${path}: ${reason}`);
      }
    }
    if (warnings.length === 0) return;
    report.list(warnings);
    const count = warnings.length;
    void vscode.window.showWarningMessage(
      `Importing gave ${count} ${count === 1 ? 'warning' : 'warnings'}, listed in the output "Cartouche".`,
    );
  };

  /** Asks for files of one format and imports them. */
  const ask = async (format: ImportFormat) => {
    const picked = await vscode.window.showOpenDialog({
      canSelectMany: true,
      defaultUri: vscode.workspace.workspaceFolders?.[0]?.uri,
      filters: { [format.label]: dialogExtensions(format) },
      openLabel: 'Import',
      title: `Import ${format.label}`,
    });
    if (picked) await importAll(picked, format);
  };

  /** The formats and the languages of code, whose command asks for a folder. */
  const askForFormat = async () => {
    const items = [
      ...formats.map((format) => ({ label: format.label, run: () => ask(format) })),
      ...LANGUAGES.map(({ label }) => ({
        label,
        run: async () => {
          await vscode.commands.executeCommand('cartouche.classDiagramFromCode');
        },
      })),
    ];
    const picked = await vscode.window.showQuickPick(items, { placeHolder: 'What to import' });
    await picked?.run();
  };

  return vscode.Disposable.from(
    ...formats.map((format) =>
      vscode.commands.registerCommand(`cartouche.import.${format.id}`, () => ask(format)),
    ),
    vscode.commands.registerCommand('cartouche.importDiagram', askForFormat),
    // The Explorer gives the file that was clicked and all that are selected.
    vscode.commands.registerCommand(
      'cartouche.importFile',
      async (clicked: unknown, selected: unknown) => {
        if (Array.isArray(selected) && selected.length > 0) {
          await importAll(selected as vscode.Uri[]);
        } else if (clicked instanceof vscode.Uri) await importAll([clicked]);
      },
    ),
  );
}
