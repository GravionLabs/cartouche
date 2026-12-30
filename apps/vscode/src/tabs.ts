import * as vscode from 'vscode';
import { yamlEnding } from './kinds';

/** The file a tab shows, as text or as a diagram. */
export function tabUri(tab: vscode.Tab | undefined): vscode.Uri | undefined {
  const input = tab?.input;
  return input instanceof vscode.TabInputText || input instanceof vscode.TabInputCustom
    ? input.uri
    : undefined;
}

/** Whether a tab shows the file, as a diagram or as text. */
export function isShown(uri: vscode.Uri): boolean {
  return vscode.window.tabGroups.all.some(({ tabs }) =>
    tabs.some((tab) => tabUri(tab)?.toString() === uri.toString()),
  );
}

/**
 * The address of a file for a dialog: an untitled document, as "Class Diagram from Code…" makes it,
 * names a place that the dialog cannot show under its own scheme.
 */
export function onDisk(uri: vscode.Uri): vscode.Uri {
  if (uri.scheme !== 'untitled') return uri;
  return uri.with({ scheme: vscode.workspace.workspaceFolders?.[0]?.uri.scheme ?? 'file' });
}

export const isDiagramFile = (uri: vscode.Uri): boolean => yamlEnding(uri.path) !== undefined;

/** The diagram a command is about: the one it was called on, else the one of the active tab. */
export function targetUri(uri: unknown): vscode.Uri | undefined {
  const target =
    uri instanceof vscode.Uri ? uri : tabUri(vscode.window.tabGroups.activeTabGroup.activeTab);
  return target && isDiagramFile(target) ? target : undefined;
}
