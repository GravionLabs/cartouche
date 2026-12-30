// The entry of the desktop extension, the only part that uses Node.

import { filesInside } from '@gravionlabs/cartouche-markdown';
import * as vscode from 'vscode';
import { activate as activateWith } from './activate';
import { loadParser } from './code-parser';

export function activate(context: vscode.ExtensionContext) {
  return activateWith(
    context,
    filesInside(() =>
      (vscode.workspace.workspaceFolders ?? [])
        .filter(({ uri }) => uri.scheme === 'file')
        .map(({ uri }) => uri.fsPath),
    ),
    loadParser,
  );
}
