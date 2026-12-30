import * as vscode from 'vscode';
import { baseName } from './export-formats';
import { kindRegistry } from './kinds';
import { saveFile } from './save-file';
import { onDisk, tabUri } from './tabs';
import type { Views } from './views';

/** The path the diagram is written to: the chosen one, with the ending of its kind. */
export function diagramPath(chosen: string, ending: string): string {
  if (chosen.toLowerCase().endsWith(ending)) return chosen;
  return `${chosen.replace(/(\.(uml|er|c4|mindmap|flow|dfd))?\.(yaml|yml)$|\.(uml|er|c4|mindmap|flow|dfd)$/i, '')}${ending}`;
}

/** "New Diagram…": asks for the kind and the file, writes an empty diagram and opens it. */
export async function newDiagramCommand(folder: unknown, views: Views): Promise<void> {
  const picked = await vscode.window.showQuickPick(
    kindRegistry.all().map((diagramKind) => ({ label: diagramKind.label, diagramKind })),
    { placeHolder: 'Kind of the new diagram' },
  );
  if (!picked) return;
  // The first pattern of a kind is that of its YAML files.
  const ending = picked.diagramKind.filePatterns[0]!.replace(/^\*/, '');

  const active = tabUri(vscode.window.tabGroups.activeTabGroup.activeTab);
  const parent =
    folder instanceof vscode.Uri
      ? folder
      : active
        ? vscode.Uri.joinPath(onDisk(active), '..')
        : vscode.workspace.workspaceFolders?.[0]?.uri;
  const chosen = await vscode.window.showSaveDialog({
    defaultUri: parent && vscode.Uri.joinPath(parent, `diagram${ending}`),
    // A dialog compares the last part of an ending only: with `uml.yaml` it would append it again.
    filters: { Diagram: ['yaml'] },
    saveLabel: 'Create',
  });
  if (!chosen) return;

  const target = chosen.with({ path: diagramPath(chosen.path, ending) });
  // The dialog has asked about the file it named, not about one with the ending added.
  if (target.path !== chosen.path && (await exists(target))) {
    const name = target.path.slice(target.path.lastIndexOf('/') + 1);
    const answer = await vscode.window.showWarningMessage(
      `${name} already exists. Replace it?`,
      { modal: true },
      'Replace',
    );
    if (answer !== 'Replace') return;
  }

  try {
    const { diagramKind: kind } = picked;
    await saveFile(target, kind.serialize(kind.create(baseName(target.path))));
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    void vscode.window.showErrorMessage(`Could not create the diagram: ${reason}`);
    return;
  }
  await views.open(target);
}

async function exists(uri: vscode.Uri): Promise<boolean> {
  try {
    await vscode.workspace.fs.stat(uri);
    return true;
  } catch {
    return false;
  }
}
