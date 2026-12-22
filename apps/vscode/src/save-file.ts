import { randomBytes } from 'node:crypto';
import * as vscode from 'vscode';
import { writeWhole } from './write-file';

/** Writes a file of the workspace or elsewhere, whole or not at all. */
export function saveFile(target: vscode.Uri, content: string | Uint8Array): Promise<void> {
  // A short name of its own: the target's may be as long as the system allows.
  const temporary = vscode.Uri.joinPath(
    target,
    '..',
    `.cartouche-${randomBytes(6).toString('hex')}.tmp`,
  );
  return writeWhole(vscode.workspace.fs, target, temporary, content);
}
