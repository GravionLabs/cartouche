import * as vscode from 'vscode';
import { randomHex } from './random';
import { writeWhole } from './write-file';

/** Writes a file of the workspace or elsewhere, whole or not at all. */
export function saveFile(target: vscode.Uri, content: string | Uint8Array): Promise<void> {
  // A short name of its own: the target's may be as long as the system allows.
  const temporary = vscode.Uri.joinPath(target, '..', `.cartouche-${randomHex(6)}.tmp`);
  return writeWhole(vscode.workspace.fs, target, temporary, content);
}
