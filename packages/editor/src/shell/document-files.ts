import { inject, Injectable, signal } from '@angular/core';
import { RecentFiles } from './recent-files';
import { DocumentRegistry, type OpenDocument } from '../documents/document-registry';
import { DraftStore } from '../documents/draft-store';
import { type DiagramEditorKind, EDITOR_KINDS } from '../documents/editor-kind';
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

const OVERWRITE = 'overwrite';
const SAVE_AS = 'save-as';

/**
 * Open, save and save as for documents of every kind, through the `Host`. The kind of a file is
 * taken from its content. A document counts as saved only once the host has written it.
 *
 * A file that a kind imports, told by its name, becomes a new document without a file.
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
  /** One file after the other, so that the tabs keep the order of the files. */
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

  /** Lets the user pick files and shows each in its tab, which is new unless the file is open. */
  async open(): Promise<void> {
    if (!this.available) return;
    this.dismiss();
    const patterns = [
      ...new Set(
        this.kinds.flatMap(({ filePatterns, importPatterns = [] }) => [
          ...filePatterns,
          ...importPatterns,
        ]),
      ),
    ];
    let files: readonly OpenedFile[] | null;
    try {
      files = await this.host.open({
        filters: patterns.length > 0 ? [{ description: 'Diagrams', patterns }] : [],
        multiple: true,
        failed: (error) => this.report(error.message),
      });
    } catch (error) {
      this.report(`The file could not be opened: ${reason(error)}`);
      return;
    }
    for (const file of files ?? []) await this.receive(file);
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

  /** Opens a file the host has read. A file that cannot be read as a diagram changes nothing. */
  receive(file: OpenedFile): Promise<void> {
    this.loading = this.loading.then(() => this.load(file));
    return this.loading;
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

  private async load(file: OpenedFile): Promise<void> {
    const { ref, content } = file;
    // The host has noted the file as used, whether it is shown or not.
    void this.recent.refresh();
    // A draft of an earlier session may hold this file: it is then its one tab.
    await this.drafts.loaded;
    const shown = () =>
      ref.key === undefined
        ? undefined
        : this.registry.documents().find(({ store }) => store.file()?.key === ref.key);
    // What is open comes to the front, with what was changed in it.
    const open = shown();
    if (open) return this.registry.activate(open.id);
    try {
      const importing = this.kinds.filter(({ importPatterns }) =>
        matches(ref.name, importPatterns),
      );
      if (importing.length > 0) return await this.import(importing, file);
      const read = await loadReader(this.kinds);
      const { editor, model, notes, schemaLine } = read(content);
      const module = await editor.load();
      // The file session may have opened it in the meantime.
      const restored = shown();
      if (restored) return this.registry.activate(restored.id);
      const opened = this.registry.openLoaded(module, {
        model,
        name: ref.name,
        file: ref,
        base: content,
        schemaLine,
      });
      if (notes.length > 0) opened.store.setNotice(notes.join(' '));
    } catch (error) {
      const retry = error instanceof ChunkError ? () => void this.receive(file) : undefined;
      this.report(`"${ref.name}" could not be opened: ${at(error)}${reason(error)}`, retry);
    }
  }

  /**
   * A new, unsaved document from a file of another tool, which is never written to. Where the
   * importers of several kinds read files of this name, the content decides; else the first kind.
   */
  private async import(
    editors: readonly DiagramEditorKind[],
    { ref, content }: OpenedFile,
  ): Promise<void> {
    const files = [{ name: ref.name, content }];
    let found;
    for (const editor of editors) {
      const module = await loadChunk(() => editor.load());
      const importer = module.kind.importers?.find(({ filePatterns }) =>
        matches(ref.name, filePatterns),
      );
      if (!importer) continue;
      const accepted = importer.accepts?.(files) === true;
      if (accepted || !found) found = { module, importer };
      if (accepted) break;
    }
    if (!found) throw new Error(`The ${editors[0]!.label} cannot import it.`);
    const { model, notes } = await found.importer.import(files);
    const name = ref.name.replace(/\.[^.]*$/, '');
    const opened = this.registry.openLoaded(found.module, { model, name, unsaved: true });
    if (notes.length > 0) opened.store.setNotice(notes.join(' '));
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

/** Whether the name has the ending of one of the patterns, each a `*` and an ending. */
function matches(name: string, patterns: readonly string[] = []): boolean {
  const lower = name.toLowerCase();
  return patterns.some((pattern) => lower.endsWith(pattern.slice(1)));
}

/** Where in the file the error is, when the reader knows it. */
function at(error: unknown): string {
  const range = (error as { range?: { line: number; column: number } } | null)?.range;
  return range ? `Line ${range.line}, column ${range.column}: ` : '';
}

function isJson(name: string): boolean {
  return /\.json$/i.test(name);
}

function reason(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
