// The entry of the extension in VS Code for the Web, where it runs in a web worker: nothing of Node,
// and every file is read through `vscode.workspace.fs`.

import { type CodeParser, createParser, type Language } from '@gravionlabs/cartouche-code';
import * as vscode from 'vscode';
import { activate as activateWith } from './activate';
import { createParsers } from './parsers';

export function activate(context: vscode.ExtensionContext) {
  const read = (file: string) =>
    vscode.workspace.fs.readFile(vscode.Uri.joinPath(context.extensionUri, 'dist', file));
  const loadParser = createParsers(async ({ grammar }: Language): Promise<CodeParser> =>
    createParser({
      grammar: await read(grammar),
      runtime: await read('web-tree-sitter.wasm'),
    }),
  );
  // The preview renders synchronously, and a file of a virtual workspace can only be read
  // asynchronously: no linked diagram file is found.
  return activateWith(context, () => undefined, loadParser);
}
