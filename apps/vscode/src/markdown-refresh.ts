import { fenceLanguages } from '@gravionlabs/cartouche-markdown/preview';
import * as vscode from 'vscode';
import { kindRegistry } from './kinds';

/**
 * The diagram files a fence language names, `*.<language>.yaml`: a saved one shows in the Markdown
 * preview. A kind that is added to the registry is watched with it.
 */
export const DIAGRAM_FILE_GLOB = `**/*.{${fenceLanguages(kindRegistry).join(',')}}.yaml`;

/** Renders the Markdown previews again when a diagram file was saved, made or removed. */
export function refreshPreviewOnChange(): vscode.Disposable {
  let pending: ReturnType<typeof setTimeout> | undefined;
  const refresh = () => {
    clearTimeout(pending);
    // One save can report several changes.
    pending = setTimeout(() => {
      void vscode.commands.executeCommand('markdown.preview.refresh');
    }, 200);
  };
  const watcher = vscode.workspace.createFileSystemWatcher(DIAGRAM_FILE_GLOB);
  return vscode.Disposable.from(
    watcher,
    watcher.onDidChange(refresh),
    watcher.onDidCreate(refresh),
    watcher.onDidDelete(refresh),
    { dispose: () => clearTimeout(pending) },
  );
}
