import * as vscode from 'vscode';
import { type Entry, LinkedPathError, resolveLinkedPath } from './linked-path';
import type { Views } from './views';

/**
 * Opens the diagram that `path`, as written in `document`, names (ADR 1017). It asks the file system of
 * the document alone, so it works where that is not the disk. Fails with a {@link LinkedPathError} for
 * a file that is missing or may not be opened.
 */
export async function openLinked(
  document: Pick<vscode.TextDocument, 'uri' | 'isUntitled'>,
  path: string,
  views: Pick<Views, 'showDiagram'>,
): Promise<void> {
  const { uri, isUntitled } = document;
  if (isUntitled) throw new LinkedPathError('denied', 'The diagram is not saved yet.');
  const target = await resolveLinkedPath(
    { document: uri.path, folder: vscode.workspace.getWorkspaceFolder(uri)?.uri.path, path },
    (candidate) => entryAt(uri.with({ path: candidate })),
  );
  await views.showDiagram(uri.with({ path: target }));
}

async function entryAt(uri: vscode.Uri): Promise<Entry> {
  try {
    const { type } = await vscode.workspace.fs.stat(uri);
    if ((type & vscode.FileType.SymbolicLink) !== 0) return 'link';
    if (type === vscode.FileType.File) return 'file';
    return type === vscode.FileType.Directory ? 'folder' : 'other';
  } catch (error) {
    // As `vscode.FileSystemError` names them.
    const { code } = error as { code?: unknown };
    if (code === 'FileNotFound' || code === 'FileNotADirectory') return 'missing';
    if (code === 'NoPermissions') {
      throw new LinkedPathError('denied', 'VS Code is not allowed to read it.');
    }
    throw error;
  }
}
