// Follows Ariadne (https://github.com/GravionLabs/ariadne): apps/vscode/src/yaml-problems.ts at
// commit 58d8016414153d1d95d87b334252690f5e75b6d6. Unlike there, only open files are checked.

import type { LinkedFile } from '@gravionlabs/cartouche-format';
import * as vscode from 'vscode';
import { isCheckedFile } from './checked-file';
import { kindRegistry } from './kinds';
import { linkedUri, lookUp } from './linked-files';
import { isShown, tabUri } from './tabs';
import { checkDiagramText, type Problem } from './yaml-diagnostics';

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

const toDiagnostic = ({ severity, message, code, range }: Problem): vscode.Diagnostic => {
  const diagnostic = new vscode.Diagnostic(
    new vscode.Range(range.line, range.character, range.endLine, range.endCharacter),
    message,
    SEVERITIES[severity],
  );
  diagnostic.source = 'Cartouche';
  diagnostic.code = code;
  return diagnostic;
};

/** Without regard to case, as a disk may have none; one check too many does no harm. */
const namedKey = (uri: vscode.Uri): string => uri.toString().toLowerCase();

/** What an open document names, and the watchers of what lies outside the workspace folders. */
interface Links {
  readonly document: vscode.TextDocument;
  readonly targets: readonly vscode.Uri[];
  readonly watcher: vscode.Disposable;
}

/**
 * The problems panel for the open `*.uml.yaml`, `*.er.yaml`, `*.c4.yaml`, `*.mindmap.yaml`, `*.flow.yaml` and
 * `*.dfd.yaml` files, as a diagram or as text, and their JSON forms `*.uml.json`, `*.er.json`, `*.c4.json`,
 * `*.mindmap.json`, `*.flow.json` and `*.dfd.json`: checked on opening and after a short pause in typing, until the
 * file is closed, it or a folder above it is gone, or it is no longer one that `isCheckedFile` takes.
 * What is wrong with the files that a document names follows when they have been looked up, and again
 * when one of them is created, changed, renamed or deleted.
 */
export class YamlProblems implements vscode.Disposable {
  private readonly diagnostics = vscode.languages.createDiagnosticCollection('cartouche');
  private readonly subscriptions: vscode.Disposable[] = [];
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
  /** Files whose tabs are closed; VS Code keeps their documents for a while. */
  private readonly closed = new Set<string>();
  /** Of the open files outside the workspace folders, which the watcher of the workspace misses. */
  private readonly watchers = new Map<string, vscode.Disposable>();
  private readonly links = new Map<string, Links>();
  /** The newest check of each file that waits for named files; an older one is of no use. */
  private readonly runs = new Map<string, symbol>();

  constructor(private readonly look: typeof lookUp = lookUp) {
    this.subscriptions.push(
      this.diagnostics,
      this.watch('**'),
      vscode.workspace.onDidChangeWorkspaceFolders(() => {
        // What lies outside the folders, and so needs watchers of its own, may be other now.
        [...this.links.keys()].forEach((key) => this.unlink(key));
        vscode.workspace.textDocuments.forEach((document) => this.check(document));
      }),
      vscode.workspace.onDidDeleteFiles(({ files }) =>
        files.forEach((uri) => {
          this.remove(uri);
          this.changed(uri);
        }),
      ),
      vscode.workspace.onDidRenameFiles(({ files }) =>
        files.forEach(({ oldUri, newUri }) => {
          this.remove(oldUri);
          this.changed(oldUri);
          this.changed(newUri);
        }),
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
    [...this.links.keys()].forEach((key) => this.unlink(key));
    this.runs.clear();
    this.subscriptions.forEach((subscription) => subscription.dispose());
  }

  /**
   * Clears the problems of what is deleted, checks it when it is there again, and checks what names
   * it. Every name, not only those of diagrams: a folder that is deleted or renamed brings no event
   * for its files.
   */
  private watch(pattern: vscode.GlobPattern): vscode.Disposable {
    const watcher = vscode.workspace.createFileSystemWatcher(pattern, false, false, false);
    return vscode.Disposable.from(
      watcher,
      watcher.onDidDelete((uri) => {
        this.remove(uri);
        this.changed(uri);
      }),
      // As git does, a file can be deleted and written again.
      watcher.onDidCreate((path) => {
        vscode.workspace.textDocuments
          .filter(({ uri }) => isAtOrBelow(uri, path))
          .forEach((document) => this.check(document));
        this.changed(path);
      }),
      // A change of an open document is an event of its own.
      watcher.onDidChange((uri) => this.changed(uri)),
    );
  }

  /** Checks, after a pause, the documents that name the path or a file below it. */
  private changed(path: vscode.Uri): void {
    const key = namedKey(path);
    this.links.forEach(({ document, targets }) => {
      const named = targets.map(namedKey);
      if (named.some((target) => target === key || target.startsWith(`${key}/`))) {
        this.later(document);
      }
    });
  }

  private watchOutside(uri: vscode.Uri): void {
    const key = uri.toString();
    if (this.watchers.has(key)) return;
    const watcher = this.watchersOutside(uri);
    if (watcher) this.watchers.set(key, watcher);
  }

  /** For a file on the disk that the watcher of the workspace misses. */
  private watchersOutside(uri: vscode.Uri): vscode.Disposable | undefined {
    if (uri.scheme !== 'file' || vscode.workspace.getWorkspaceFolder(uri)) return undefined;
    // Every folder above the file, each without what is below: any of them can be deleted or
    // renamed. Not names in the patterns: they can hold characters that mean something there.
    const watchers: vscode.Disposable[] = [];
    for (let child = uri; ;) {
      const folder = vscode.Uri.joinPath(child, '..');
      if (folder.path === child.path) break;
      watchers.push(this.watch(new vscode.RelativePattern(folder, '*')));
      child = folder;
    }
    return vscode.Disposable.from(...watchers);
  }

  /** Remembers what the document names; watchers only anew when that is other than before. */
  private link(document: vscode.TextDocument, targets: readonly vscode.Uri[]): void {
    const key = document.uri.toString();
    if (targets.length === 0) return this.unlink(key);
    const before = this.links.get(key);
    const same =
      before?.targets.length === targets.length &&
      before.targets.every((target, index) => target.toString() === targets[index]?.toString());
    if (same) {
      this.links.set(key, { ...before, document });
      return;
    }
    const watchers = targets.flatMap((target) => this.watchersOutside(target) ?? []);
    this.links.set(key, { document, targets, watcher: vscode.Disposable.from(...watchers) });
    before?.watcher.dispose();
  }

  private unlink(key: string): void {
    this.links.get(key)?.watcher.dispose();
    this.links.delete(key);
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
    // The text is newer than what a running check has read.
    this.runs.delete(key);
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
    const key = uri.toString();
    this.runs.delete(key);
    const { problems, paths, about } = checkDiagramText(document.getText(), kindRegistry);
    this.diagnostics.set(uri, problems.map(toDiagnostic));
    // A document that was never saved has no folder to look beside.
    const named = uri.scheme === 'untitled' ? [] : paths;
    const targets = named.map((path) => linkedUri(uri, path));
    this.link(document, targets);
    if (named.length === 0) return;
    const run = Symbol();
    this.runs.set(key, run);
    void Promise.all(targets.map((target) => this.look(target, kindRegistry))).then((found) => {
      // Not of a newer text, and not of a file that is closed or gone by now.
      if (this.runs.get(key) !== run) return;
      this.runs.delete(key);
      const files = new Map<string, LinkedFile>();
      found.forEach((file, index) => {
        if (file) files.set(named[index]!, file);
      });
      this.diagnostics.set(uri, [...problems, ...about(files)].map(toDiagnostic));
    });
  }

  private clear(uri: vscode.Uri): void {
    clearTimeout(this.timers.get(uri.toString()));
    this.timers.delete(uri.toString());
    this.runs.delete(uri.toString());
    this.unlink(uri.toString());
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
