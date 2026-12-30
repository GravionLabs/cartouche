import { inject, Injectable, signal } from '@angular/core';
import type { Importer, InputFile } from '@gravionlabs/cartouche-format';
import { importPatterns } from './import-formats';
import { RecentFiles } from './recent-files';
import { DocumentRegistry, type OpenDocument } from '../documents/document-registry';
import { DraftStore } from '../documents/draft-store';
import {
  type DiagramEditorModule,
  EDITOR_KINDS,
  type ImportFormat,
} from '../documents/editor-kind';
import { FileWatch } from '../documents/file-watch';
import { ChunkError, loadChunk, loadReader } from '../documents/load-reader';
import {
  type FileEntry,
  type FileRef,
  HostError,
  type OpenedFile,
  type RecentFile,
} from '../host/host';
import { HOST } from '../host/host-token';

/** Something to tell the user about a file that belongs to no open document. */
export interface FileMessage {
  readonly text: string;
  /** Set when what failed can be tried again. */
  readonly retry?: () => void;
}

/** An importer of a kind, and the files it may read. */
interface ImportReader {
  readonly module: DiagramEditorModule;
  readonly importer: Importer<unknown>;
  /** Of the importer, as far as the editor of the kind names them too. */
  reads(name: string): boolean;
}

/** Files that become one document. */
interface ImportGroup {
  /** In the order they were picked; at least one. */
  readonly files: readonly OpenedFile[];
  /** Unset when no importer reads them. */
  readonly reader?: ImportReader;
  /** Set for a file that no importer accepts and that has the name of a diagram. */
  readonly diagram?: boolean;
}

const OVERWRITE = 'overwrite';
const SAVE_AS = 'save-as';
/** The endings that a diagram can have, so that the name alone does not make a file an import. */
const DIAGRAM_NAME = /\.(ya?ml|json)$/i;

/**
 * Open, save and save as for documents of every kind, through the `Host`. The kind of a file is
 * taken from its content. A document counts as saved only once the host has written it.
 *
 * A file that a kind imports becomes a new document without a file; the files picked in one go
 * become one document when their importer reads them `together`. Such a file is told by its name,
 * and by its content too when a diagram can have the name as well: then it is imported only when an
 * importer accepts it, and else read as a diagram, as the command does.
 */
@Injectable({ providedIn: 'root' })
export class DocumentFiles {
  private readonly host = inject(HOST);
  private readonly registry = inject(DocumentRegistry);
  private readonly kinds = inject(EDITOR_KINDS);
  private readonly watch = inject(FileWatch);
  private readonly recent = inject(RecentFiles);
  private readonly drafts = inject(DraftStore);
  /** The documents that are being saved: a second save would see the first as a change by others. */
  private readonly saving = new Set<string>();
  /** What was picked in one go after the other, so that the tabs keep the order of the files. */
  private loading = Promise.resolve();

  /** Whether the host has files at all. */
  readonly available = this.host.abilities.has('files');

  private readonly shown = signal<readonly FileMessage[]>([]);
  /** Why files could not be opened. */
  readonly messages = this.shown.asReadonly();

  dismiss(): void {
    this.shown.set([]);
  }

  report(text: string, retry?: () => void): void {
    this.shown.update((messages) => [...messages, { text, retry }]);
  }

  /** Tries again what a message is about, which it then replaces. */
  retry(message: FileMessage): void {
    this.shown.update((messages) => messages.filter((shown) => shown !== message));
    message.retry?.();
  }

  /**
   * Lets the user pick files and shows each in its tab, which is new unless the file is open. Those
   * of an importer that reads them `together` share one.
   */
  async open(): Promise<void> {
    const patterns = [
      ...new Set(this.kinds.flatMap((kind) => [...kind.filePatterns, ...importPatterns(kind)])),
    ];
    await this.pick('Diagrams', patterns);
  }

  /**
   * Like `open`, but the dialog offers the files of one format of another tool only, and its
   * importers read them whatever comes before the last ending of their names.
   */
  async importFiles(format: ImportFormat): Promise<void> {
    await this.pick(format.label, format.patterns, format);
  }

  private async pick(
    description: string,
    patterns: readonly string[],
    format?: ImportFormat,
  ): Promise<void> {
    if (!this.available) return;
    this.dismiss();
    let files: readonly OpenedFile[] | null;
    try {
      files = await this.host.open({
        filters: patterns.length > 0 ? [{ description, patterns }] : [],
        multiple: true,
        failed: (error) => this.report(error.message),
      });
    } catch (error) {
      this.report(`The file could not be opened: ${reason(error)}`);
      return;
    }
    if (files) await this.enqueue(files, format);
  }

  /** Opens a file of the recent ones; the host takes one that is gone off its list. */
  async openRecent(recent: RecentFile): Promise<void> {
    this.dismiss();
    try {
      const file = await this.host.openRecent(recent);
      if (file) await this.receive(file);
    } catch (error) {
      const gone = error instanceof HostError && error.code === 'not-found';
      this.report(
        gone
          ? `"${recent.name}" no longer exists and was removed from the recent files.`
          : `"${recent.name}" could not be opened: ${reason(error)}`,
      );
      await this.recent.refresh();
    }
  }

  /**
   * Opens files the host has read in one go. A file that cannot be read as a diagram changes
   * nothing.
   */
  receive(...files: readonly OpenedFile[]): Promise<void> {
    return this.enqueue(files);
  }

  private enqueue(files: readonly OpenedFile[], format?: ImportFormat): Promise<void> {
    this.loading = this.loading.then(() => this.loadAll(files, format));
    return this.loading;
  }

  /**
   * Shows a file that a document names, in the tab it has or in a new one: always as a diagram, never
   * as an import. Resolves to why it cannot be shown, for the caller to tell, or to `null`.
   */
  showDiagram(file: OpenedFile): Promise<string | null> {
    const shown = this.loading.then(async () => {
      void this.recent.refresh();
      await this.drafts.loaded;
      try {
        await this.show(file);
        return null;
      } catch (error) {
        return `${at(error)}${reason(error)}`;
      }
    });
    this.loading = shown.then(() => {});
    return shown;
  }

  async save(document: OpenDocument | null = this.registry.active()): Promise<void> {
    await this.exclusively(document, async (open) => {
      const ref = open.store.file();
      // A JSON file is a copy for exchange and is never written back (ADR 0005).
      if (
        ref &&
        !ref.readOnly &&
        !isJson(ref.name) &&
        // A deleted file is not written again without asking where.
        !this.watch.deleted(open.id) &&
        this.host.abilities.has('save-in-place')
      ) {
        await this.writeInPlace(open, ref);
      } else await this.writeAs(open);
    });
  }

  async saveAs(document: OpenDocument | null = this.registry.active()): Promise<void> {
    await this.exclusively(document, (open) => this.writeAs(open));
  }

  /**
   * Gives a listed file another name. Its tab, if it has one, follows with its unsaved changes and
   * saves to the new file from then on. Fails with the reason, and the tab then keeps its old file;
   * also while the document is being saved, which is then not renamed.
   */
  async rename(file: FileEntry, name: string, patterns: readonly string[]): Promise<void> {
    await this.changeListed(
      file,
      () => this.host.renameFile(file, name, patterns),
      (document) => {
        const ref = document.store.file()!;
        return this.watch.rename(document, () => this.host.renameFile(file, name, patterns, ref));
      },
    );
  }

  /**
   * Moves a listed file to the trash. Its tab, if it has one, stays with its model, marked as
   * deleted, and saving it asks for a place. Fails with the reason, and file and tab then stay as
   * they were; also while the document is being saved, which is then not deleted.
   */
  async delete(file: FileEntry): Promise<void> {
    await this.changeListed(
      file,
      () => this.host.deleteFile(file),
      (document) => this.watch.delete(document, () => this.host.deleteFile(file)),
    );
  }

  /** `open` for a file that has a tab, `closed` for one that has none; then the recent files. */
  private async changeListed(
    file: FileEntry,
    closed: () => Promise<unknown>,
    open: (document: OpenDocument) => Promise<void>,
  ): Promise<void> {
    const document = this.registry.documents().find(({ store }) => store.file()?.key === file.key);
    if (!document) await closed();
    else {
      if (this.saving.has(document.id)) {
        throw new HostError('other', `"${file.name}" is being saved. Try again.`);
      }
      // No save while the file is not at a place that is certain.
      this.saving.add(document.id);
      try {
        await open(document);
      } finally {
        this.saving.delete(document.id);
      }
    }
    await this.recent.refresh();
  }

  private async loadAll(files: readonly OpenedFile[], format?: ImportFormat): Promise<void> {
    // The host has noted the files as used, whether they are shown or not.
    void this.recent.refresh();
    // A draft of an earlier session may hold one of the files: it is then its one tab.
    await this.drafts.loaded;
    const foreign = files.filter(
      ({ ref }) =>
        !this.tabOf(ref) &&
        this.kinds.some((kind) => imports(ref.name, importPatterns(kind), format)),
    );
    const groups = await this.importGroups(foreign, format);
    for (const file of files) {
      if (!foreign.includes(file)) await this.load(file);
      else {
        // A group has the place of its first file among the tabs.
        const group = groups.find((candidate) => candidate.files[0] === file);
        if (group) await (group.diagram ? this.load(file) : this.import(group));
      }
    }
  }

  private tabOf(ref: FileRef): OpenDocument | undefined {
    return ref.key === undefined
      ? undefined
      : this.registry.documents().find(({ store }) => store.file()?.key === ref.key);
  }

  private async load(file: OpenedFile): Promise<void> {
    try {
      await this.show(file);
    } catch (error) {
      this.notOpened([file], error);
    }
  }

  /** Fails when the file cannot be read as a diagram; nothing has changed then. */
  private async show({ ref, content }: OpenedFile): Promise<void> {
    // What is open comes to the front, with what was changed in it.
    const open = this.tabOf(ref);
    if (open) return this.registry.activate(open.id);
    const read = await loadReader(this.kinds);
    const { editor, model, notes, schemaLine } = read(content);
    const module = await editor.load();
    // The file session may have opened it in the meantime.
    const restored = this.tabOf(ref);
    if (restored) return this.registry.activate(restored.id);
    const opened = this.registry.openLoaded(module, {
      model,
      name: ref.name,
      file: ref,
      base: content,
      schemaLine,
    });
    if (notes.length > 0) opened.store.setNotice(notes.join(' '));
  }

  /**
   * The documents to make of files of other tools; none, and a message, when the importers cannot be
   * loaded: only they say which files belong together.
   */
  private async importGroups(
    files: readonly OpenedFile[],
    format?: ImportFormat,
  ): Promise<readonly ImportGroup[]> {
    if (files.length === 0) return [];
    const editors = this.kinds.filter((kind) =>
      files.some(({ ref }) => imports(ref.name, importPatterns(kind), format)),
    );
    try {
      const modules = await loadChunk(() => Promise.all(editors.map((editor) => editor.load())));
      const readers = modules.flatMap((module, at) =>
        (module.kind.importers ?? []).map((importer) => ({
          module,
          importer,
          reads: (name: string) =>
            imports(name, importPatterns(editors[at]!), format) &&
            imports(name, importer.filePatterns, format),
        })),
      );
      return groupImports(files, readers);
    } catch (error) {
      this.notOpened(files, error, format);
      return [];
    }
  }

  /** A new, unsaved document from files of another tool, which are never written to. */
  private async import({ files, reader }: ImportGroup): Promise<void> {
    try {
      if (!reader) throw new Error('No kind of diagram can import it.');
      const { model, notes } = await reader.importer.import(files.map(inputFile));
      const name = files[0]!.ref.name.replace(/\.[^.]*$/, '');
      const opened = this.registry.openLoaded(reader.module, { model, name, unsaved: true });
      if (notes.length > 0) opened.store.setNotice(notes.join(' '));
    } catch (error) {
      this.notOpened(files, error);
    }
  }

  /** One message for files that were to be opened as one; at least one file. */
  private notOpened(files: readonly OpenedFile[], error: unknown, format?: ImportFormat): void {
    const others = files.length - 1;
    const names =
      `"${files[0]!.ref.name}"` +
      (others > 0 ? ` and ${others} other ${others === 1 ? 'file' : 'files'}` : '');
    // Of several files, nobody knows which one the place is in.
    const place = others > 0 ? '' : at(error);
    const retry = error instanceof ChunkError ? () => void this.enqueue(files, format) : undefined;
    this.report(`${names} could not be opened: ${place}${reason(error)}`, retry);
  }

  private async exclusively(
    document: OpenDocument | null,
    write: (document: OpenDocument) => Promise<void>,
  ): Promise<void> {
    if (!document || !this.available || this.saving.has(document.id)) return;
    this.saving.add(document.id);
    try {
      await write(document);
    } finally {
      this.saving.delete(document.id);
    }
  }

  private async writeInPlace(
    document: OpenDocument,
    ref: FileRef,
    overwrite = false,
  ): Promise<void> {
    const { store } = document;
    // The host cannot see this change: the ref was made after it.
    if (!overwrite && store.diverged()) return this.askToOverwrite(document, ref);
    try {
      const model = store.model();
      const content = store.fileText(model);
      const saved = await this.host.save(ref, content, { overwrite });
      store.markSaved(model, saved.name, saved, content);
    } catch (error) {
      if (overwrite || !(error instanceof HostError) || error.code !== 'changed-on-disk') {
        this.failed(document, error);
        return;
      }
      await this.askToOverwrite(document, ref);
    }
  }

  private async askToOverwrite(document: OpenDocument, ref: FileRef): Promise<void> {
    const answer = await this.host.confirm({
      title: 'File changed on disk',
      message: `"${ref.name}" has changed on disk since it was opened or saved. Overwriting it loses those changes.`,
      answers: [
        { id: OVERWRITE, label: 'Overwrite' },
        { id: SAVE_AS, label: 'Save as…' },
        { id: 'cancel', label: 'Cancel' },
      ],
    });
    if (answer === OVERWRITE) await this.writeInPlace(document, ref, true);
    else if (answer === SAVE_AS) await this.writeAs(document);
  }

  private async writeAs(document: OpenDocument): Promise<void> {
    const { store } = document;
    try {
      const model = store.model();
      const content = store.fileText(model);
      const ref = await this.host.saveAs(suggestedName(document), content);
      if (ref) {
        store.markSaved(model, ref.name, ref, content);
        await this.recent.refresh();
      }
    } catch (error) {
      this.failed(document, error);
    }
  }

  private failed({ store }: OpenDocument, error: unknown): void {
    console.error(error);
    store.setError(`"${store.name()}" could not be saved: ${reason(error)}`);
  }
}

/**
 * The name of its file, or the name of the document with the ending of its kind. For a JSON file it
 * is the name of the YAML file beside it: a document is always saved as YAML (ADR 0005).
 */
export function suggestedName({ store }: OpenDocument): string {
  const file = store.file();
  if (file && !isJson(file.name)) return file.name;
  const ending = store.kind.filePatterns[0]?.replace(/^\*/, '') ?? '';
  const full = file?.name ?? store.name();
  // The ending of a JSON file of the kind, such as `.er.json`, goes as a whole.
  const json = store.kind.filePatterns
    .map((pattern) => pattern.slice(1))
    .find((candidate) => isJson(candidate) && full.toLowerCase().endsWith(candidate));
  const name = json ? full.slice(0, -json.length) : full.replace(/\.json$/i, '');
  return name.endsWith(ending) ? name : `${name}${ending}`;
}

/**
 * Puts files that are read together into one group and each other file into one of its own. Where
 * several importers read a file, the content decides; else the first of them, but for a name that a
 * diagram can have: without an importer that accepts it, such a file is a diagram.
 */
function groupImports(
  files: readonly OpenedFile[],
  readers: readonly ImportReader[],
): readonly ImportGroup[] {
  // An importer that reads its files together judges them once, and all of them.
  const acceptsAll = new Set(
    readers.filter((reader) => {
      const { importer } = reader;
      if (!importer.together) return false;
      const all = files.filter(({ ref }) => reader.reads(ref.name));
      return all.length > 0 && importer.accepts?.(all.map(inputFile)) === true;
    }),
  );
  const groups: { files: OpenedFile[]; reader?: ImportReader; diagram?: boolean }[] = [];
  for (const file of files) {
    const candidates = readers.filter((candidate) => candidate.reads(file.ref.name));
    const ambiguous = DIAGRAM_NAME.test(file.ref.name);
    const reader =
      candidates.find((candidate) =>
        candidate.importer.together
          ? acceptsAll.has(candidate)
          : candidate.importer.accepts?.([inputFile(file)]) === true,
      ) ?? (ambiguous ? undefined : candidates[0]);
    const group = reader?.importer.together
      ? groups.find((other) => other.reader === reader)
      : undefined;
    if (group) group.files.push(file);
    else groups.push({ files: [file], reader, diagram: !reader && ambiguous });
  }
  return groups;
}

function inputFile({ ref, content }: OpenedFile): InputFile {
  return { name: ref.name, content };
}

/**
 * Whether the name is one of the patterns. Of a format the user chose, only its own count, each with
 * its last ending alone: `*compose.yml` → `*.yml`, so that `stack.yml` can be imported. A file with
 * no ending of the format is read as if none was chosen.
 */
function imports(name: string, patterns: readonly string[], format?: ImportFormat): boolean {
  if (!format || !matches(name, lastEndings(format.patterns))) return matches(name, patterns);
  return matches(name, lastEndings(patterns.filter((one) => format.patterns.includes(one))));
}

function lastEndings(patterns: readonly string[]): readonly string[] {
  return patterns.map((pattern) => `*${pattern.slice(pattern.lastIndexOf('.'))}`);
}

/** Whether the name is one of the patterns, in which each `*` stands for any text. */
function matches(name: string, patterns: readonly string[]): boolean {
  return patterns.some((pattern) => {
    const parts = pattern.split('*').map((part) => part.replace(/[.\\+?^${}()|[\]]/g, '\\$&'));
    return new RegExp(`^${parts.join('.*')}$`, 'is').test(name);
  });
}

/** Where in the file the error is, when the reader knows it. */
function at(error: unknown): string {
  const range = (error as { range?: { line: number; column: number } } | null)?.range;
  return range ? `Line ${range.line}, column ${range.column}: ` : '';
}

function isJson(name: string): boolean {
  return /\.json$/i.test(name);
}

export function reason(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
