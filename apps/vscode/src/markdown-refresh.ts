import * as vscode from 'vscode';

/** Renders the Markdown previews again when a diagram file was saved, made or removed. */
export function refreshPreviewOnChange(): vscode.Disposable {
  let pending: NodeJS.Timeout | undefined;
  const refresh = () => {
    clearTimeout(pending);
    // One save can report several changes.
    pending = setTimeout(() => {
      void vscode.commands.executeCommand('markdown.preview.refresh');
    }, 200);
  };
  const watcher = vscode.workspace.createFileSystemWatcher('**/*.{uml,er}.yaml');
  return vscode.Disposable.from(
    watcher,
    watcher.onDidChange(refresh),
    watcher.onDidCreate(refresh),
    watcher.onDidDelete(refresh),
    { dispose: () => clearTimeout(pending) },
  );
}
