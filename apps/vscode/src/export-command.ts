// Follows Ariadne (https://github.com/GravionLabs/ariadne): apps/vscode/src/export-command.ts at
// commit 58d8016414153d1d95d87b334252690f5e75b6d6.

import { PNG_MAX_SIDE, PNG_SCALE } from '@gravionlabs/cartouche-format';
import * as vscode from 'vscode';
import { baseName, type ExportChoice, exportChoices, type Rasterise } from './export-formats';
import { kindRegistry } from './kinds';
import { onDisk, targetUri } from './tabs';
import { saveFile } from './save-file';

/**
 * "Export Diagram…": one of the formats of the open diagram, as it is in the editor, saved where the
 * dialog of VS Code says.
 */
export async function exportCommand(uri: unknown, rasterise: Rasterise): Promise<void> {
  const diagram = targetUri(uri);
  if (!diagram) {
    void vscode.window.showWarningMessage(
      'Open a diagram (*.uml.yaml, *.er.yaml, *.c4.yaml, *.mindmap.yaml, *.flow.yaml, *.dfd.yaml) to export it.',
    );
    return;
  }
  const file = diagram.path.slice(diagram.path.lastIndexOf('/') + 1);
  try {
    const text = (await vscode.workspace.openTextDocument(diagram)).getText();
    const choices: (vscode.QuickPickItem & { choice: ExportChoice })[] = exportChoices(
      text,
      baseName(diagram.path),
      kindRegistry,
      rasterise,
    ).map((choice) => ({ label: choice.label, choice }));
    const picked = await vscode.window.showQuickPick(choices, {
      placeHolder: `Export ${file} as…`,
    });
    if (!picked) return;

    for (const { file: made, reducedTo } of await picked.choice.make()) {
      const extension = made.name.slice(made.name.lastIndexOf('.') + 1);
      const target = await vscode.window.showSaveDialog({
        defaultUri: vscode.Uri.joinPath(onDisk(diagram), '..', made.name),
        filters: { [picked.label]: [extension] },
        saveLabel: 'Export',
      });
      if (!target) return;
      await saveFile(target, made.content);
      if (reducedTo !== undefined) {
        void vscode.window.showInformationMessage(
          `The PNG is reduced to ${reducedTo.toFixed(2)} times the size of the SVG instead of ${PNG_SCALE}, to stay within ${PNG_MAX_SIDE} px per side.`,
        );
      }
    }
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    void vscode.window.showErrorMessage(`Could not export ${file}: ${reason}`);
  }
}
