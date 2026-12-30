// Looks up the files that a diagram names, for Problems; as `linkedFilesBeside` of `cartouche lint`,
// but through the file system of VS Code. Of a named file, only what kind it is leaves this module.

import {
  DiagramFormatError,
  type KindRegistry,
  type LinkedFile,
  readDocumentKind,
  YAML_LIMITS,
} from '@gravionlabs/cartouche-format';
import * as vscode from 'vscode';

/** The address of the file at a relative path, seen from the folder of the document. */
export const linkedUri = (document: vscode.Uri, path: string): vscode.Uri =>
  vscode.Uri.joinPath(document, '..', path);

/**
 * What stands at the address: `undefined` for what may not be read, cannot be told or is larger than
 * any diagram. Only files are read.
 */
export async function lookUp(
  uri: vscode.Uri,
  registry: KindRegistry,
): Promise<LinkedFile | undefined> {
  let text: string;
  try {
    const { type, size } = await vscode.workspace.fs.stat(uri);
    // A link that leads nowhere: its type is that of nothing but a link.
    if (type === vscode.FileType.SymbolicLink) return { found: false };
    if ((type & vscode.FileType.File) === 0) return { found: true };
    if (size > YAML_LIMITS.maxBytes) return undefined;
    const content = await vscode.workspace.fs.readFile(uri);
    // With a byte order mark, if there is one, as the command reads it.
    text = new TextDecoder('utf-8', { ignoreBOM: true }).decode(content);
  } catch (error) {
    // As `vscode.FileSystemError` names them.
    const { code } = error as { code?: unknown };
    return code === 'FileNotFound' || code === 'FileNotADirectory' ? { found: false } : undefined;
  }
  try {
    return { found: true, kind: readDocumentKind(text, registry) };
  } catch (error) {
    return error instanceof DiagramFormatError ? { found: true } : undefined;
  }
}
