// Follows Ariadne (https://github.com/GravionLabs/ariadne): apps/vscode/src/yaml-problems.ts at
// commit 58d8016414153d1d95d87b334252690f5e75b6d6. Unlike there, only open files are checked.

import * as vscode from 'vscode';
import { isCheckedFile } from './checked-file';
import { kindRegistry } from './kinds';
import { isShown, tabUri } from './tabs';
import { checkDiagramText } from './yaml-diagnostics';

const PAUSE_MS = 300;

const SEVERITIES = {
  error: vscode.DiagnosticSeverity.Error,
  warning: vscode.DiagnosticSeverity.Warning,
  info: vscode.DiagnosticSeverity.Information,
};

const isChecked = (uri: vscode.Uri): boolean =>
  isCheckedFile(uri.scheme, uri.path, vscode.workspace.getWorkspaceFolder(uri) !== undefined);

const isAtOrBelow = (uri: vscode.Uri, path: vscode.Uri): boolean =>
  uri.toString() === path.toString() || uri.toString().startsWith(`${path.toString()}/`);

/**
 * The problems panel for the open `*.uml.yaml`, `*.er.yaml`, `*.c4.yaml`, `*.mindmap.yaml`, `*.flow.yaml` and
 * `*.dfd.yaml` files, as a diagram or as text, and their JSON forms `*.uml.json`, `*.er.json`, `*.c4.json`,
 * `*.mindmap.json`, `*.flow.json` and `*.dfd.json`: checked on opening and after a short pause in typing, until the
 * file is closed, it or a folder above it is gone, or it is no longer one that `isCheckedFile` takes.
 */
export class YamlProblems implements vscode.Disposable {
  private readonly diagnostics = vscode.languages.createDiagnosticCollection('cartouche');
  private readonly subscriptions: vscode.Disposable[] = [];
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
  /** Files whose tabs are closed; VS Code keeps their documents for a while. */
  private readonly closed = new Set<string>();
  /** Of the open files outside the workspace folders, which the watcher of the workspace misses. */
  private readonly watchers = new Map<string, vscode.Disposable>();

  constructor() {
    this.subscriptions.push(
      this.diagnostics,
      this.watch('**'),
      vscode.workspace.onDidChangeWorkspaceFolders(() =>
        vscode.workspace.textDocuments.forEach((document) => this.check(document)),
      ),
      vscode.workspace.onDidDeleteFiles(({ files }) => files.forEach((uri) => this.remove(uri))),
      vscode.workspace.onDidRenameFiles(({ files }) =>
        files.forEach(({ oldUri }) => this.remove(oldUri)),
      ),
      vscode.workspace.onDidOpenTextDocument((document) => {
        this.closed.delete(document.uri.toString());
        this.check(document);
      }),
      vscode.workspace.onDidChangeTextDocument(({ document, contentChanges }) => {
        if (contentChanges.length > 0) this.later(document);
      }),
      vscode.workspace.onDidCloseTextDocument(({ uri }) => {
        this.clear(uri);
        this.unwatch(uri);
      }),
      vscode.window.tabGroups.onDidChangeTabs(({ opened, closed }) => {
        for (const uri of closed.map(tabUri)) {
          if (!uri || isShown(uri)) continue;
          this.clear(uri);
          this.unwatch(uri);
          this.closed.add(uri.toString());
        }
        for (const uri of opened.map(tabUri)) {
          if (!uri) continue;
          this.closed.delete(uri.toString());
          this.checkOpen(uri);
        }
      }),
    );
    vscode.workspace.textDocuments.forEach((document) => this.check(document));
  }

  dispose(): void {
    this.timers.forEach((timer) => clearTimeout(timer));
    this.timers.clear();
    this.watchers.forEach((watcher) => watcher.dispose());
    this.watchers.clear();
    this.subscriptions.forEach((subscription) => subscription.dispose());
  }

  /**
   * Clears the problems of what is deleted and checks it when it is there again. Every name, not
   * only those of diagrams: a folder that is deleted or renamed brings no event for its files.
   */
  private watch(pattern: vscode.GlobPattern): vscode.Disposable {
    const watcher = vscode.workspace.createFileSystemWatcher(pattern, false, true, false);
    return vscode.Disposable.from(
      watcher,
      watcher.onDidDelete((uri) => this.remove(uri)),
      // As git does, a file can be deleted and written again.
      watcher.onDidCreate((path) =>
        vscode.workspace.textDocuments
          .filter(({ uri }) => isAtOrBelow(uri, path))
          .forEach((document) => this.check(document)),
      ),
    );
  }

  private watchOutside(uri: vscode.Uri): void {
    const key = uri.toString();
    if (uri.scheme !== 'file' || this.watchers.has(key)) return;
    if (vscode.workspace.getWorkspaceFolder(uri)) return;
    // Every folder above the file, each without what is below: any of them can be deleted or
    // renamed. Not names in the patterns: they can hold characters that mean something there.
    const watchers: vscode.Disposable[] = [];
    for (let child = uri; ;) {
      const folder = vscode.Uri.joinPath(child, '..');
      if (folder.path === child.path) break;
      watchers.push(this.watch(new vscode.RelativePattern(folder, '*')));
      child = folder;
    }
    this.watchers.set(key, vscode.Disposable.from(...watchers));
  }

  private unwatch(uri: vscode.Uri): void {
    this.watchers.get(uri.toString())?.dispose();
    this.watchers.delete(uri.toString());
  }

  private checkOpen(uri: vscode.Uri): void {
    const open = vscode.workspace.textDocuments.find(
      (document) => document.uri.toString() === uri.toString(),
    );
    if (open) this.check(open);
  }

  private later(document: vscode.TextDocument): void {
    if (!isChecked(document.uri)) return;
    const key = document.uri.toString();
    clearTimeout(this.timers.get(key));
    this.timers.set(
      key,
      setTimeout(() => this.check(document), PAUSE_MS),
    );
  }

  private check(document: vscode.TextDocument): void {
    const { uri } = document;
    // Also when its folder has left the workspace.
    if (!isChecked(uri)) return this.clear(uri);
    if (document.isClosed || this.closed.has(uri.toString())) return;
    this.watchOutside(uri);
    this.diagnostics.set(
      uri,
      checkDiagramText(document.getText(), kindRegistry).map(
        ({ severity, message, code, range }) => {
          const diagnostic = new vscode.Diagnostic(
            new vscode.Range(range.line, range.character, range.endLine, range.endCharacter),
            message,
            SEVERITIES[severity],
          );
          diagnostic.source = 'Cartouche';
          diagnostic.code = code;
          return diagnostic;
        },
      ),
    );
  }

  private clear(uri: vscode.Uri): void {
    clearTimeout(this.timers.get(uri.toString()));
    this.timers.delete(uri.toString());
    this.diagnostics.delete(uri);
  }

  /** A file or a folder that is gone. */
  private remove(gone: vscode.Uri): void {
    const inside: vscode.Uri[] = [];
    this.diagnostics.forEach((uri) => {
      if (isAtOrBelow(uri, gone)) inside.push(uri);
    });
    inside.forEach((uri) => this.clear(uri));
  }
}
