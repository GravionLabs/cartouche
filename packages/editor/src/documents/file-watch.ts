import { DestroyRef, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { schemaLineOf } from '@gravionlabs/cartouche-format/schema-line';
import { type FileRef, HostError, type OpenedFile } from '../host/host';
import { HOST } from '../host/host-token';
import { DocumentRegistry, type OpenDocument } from './document-registry';
import { TypedFields } from './typed-fields';
import { Selection, SourceDraft } from './view-state';

/** What others did to the file of a document, and the user has not answered yet. */
export type FileChange = 'changed' | 'deleted';

interface Watched {
  readonly ref: FileRef;
  readonly stop: () => void;
  /** Counts the changes reported: only what was read for the last one holds. */
  reports: number;
  /** Deleted and not there again, also after the message was dismissed. */
  gone: boolean;
}

/**
 * Watches the files of the open documents through the `Host`. A document with nothing to lose takes
 * over what others wrote to its file and says so. Otherwise, and for a file that is deleted or cannot
 * be read, the change is kept until the user answers it; nothing of the document is replaced before
 * that. A host without the ability `watch` makes this do nothing.
 */
@Injectable({ providedIn: 'root' })
export class FileWatch {
  private readonly host = inject(HOST);
  private readonly registry = inject(DocumentRegistry);
  private readonly fields = inject(TypedFields);
  /** By the id of the document. */
  private readonly watched = new Map<string, Watched>();

  private readonly pending = signal<ReadonlyMap<string, FileChange>>(new Map());
  /** By the id of the document: several changes in a row are one. */
  readonly changes = this.pending.asReadonly();

  constructor() {
    if (!this.host.abilities.has('watch')) return;
    effect(() => {
      const documents = this.registry.documents();
      const files = documents.map((document) => [document, document.store.file()] as const);
      untracked(() => {
        for (const [id] of this.watched) {
          if (!documents.some((document) => document.id === id)) this.end(id);
        }
        for (const [document, ref] of files) this.follow(document, ref);
      });
    });
    inject(DestroyRef).onDestroy(() => {
      for (const [id] of this.watched) this.end(id);
    });
  }

  /** Whether the file of a document is gone. */
  deleted(id: string): boolean {
    return this.watched.get(id)?.gone ?? false;
  }

  /** The user keeps the document as it is; saving it then asks, as the file has changed. */
  keep(id: string): void {
    this.settle(id, null);
  }

  /**
   * Renames the file of a document through `rename`, which gives its new ref. The watch of the old
   * ref stops before, so that the old name is not seen to be gone, and the document follows the new
   * ref, with what was asked about the file still asked. When `rename` fails, the old ref is watched
   * again.
   */
  async rename(document: OpenDocument, rename: () => Promise<FileRef | null>): Promise<void> {
    const { id, store } = document;
    const watched = this.watched.get(id);
    watched?.stop();
    // Another object, so that what is being read for the old ref is dropped.
    const paused = watched && { ...watched, stop: () => {}, reports: 0 };
    if (paused) this.watched.set(id, paused);
    let renamed: FileRef | null = null;
    try {
      renamed = await rename();
    } finally {
      // Not when the document was closed meanwhile.
      const open = this.registry.documents().includes(document);
      if (paused && this.watched.get(id) === paused) {
        this.watched.delete(id);
        const ref = renamed ?? paused.ref;
        if (open) this.start(document, ref, paused.gone);
      }
      if (open && renamed) store.rename(renamed);
    }
  }

  /**
   * Deletes the file of a document through `remove`. The document then stays, marked as one whose
   * file is deleted, without waiting for the watch: a host need not report what it did itself. When
   * `remove` fails, nothing changes.
   */
  async delete(document: OpenDocument, remove: () => Promise<void>): Promise<void> {
    await remove();
    // Closed meanwhile.
    if (!this.registry.documents().includes(document)) return;
    const watched = this.watched.get(document.id);
    if (watched) {
      // What is being read for a change reported before is dropped.
      watched.reports++;
      watched.gone = true;
    }
    document.store.markMissing();
    this.settle(document.id, 'deleted');
  }

  /**
   * Replaces the model by that of the file, as one undo step. What is selected and still there stays
   * selected. A file that cannot be read changes nothing, and the question stays; so does a model
   * edited while the file was read. A change reported meanwhile is handled afterwards.
   */
  async reload(document: OpenDocument): Promise<void> {
    const { id, store } = document;
    const watched = this.watched.get(id);
    if (!watched) return;
    const before = store.model();
    const line = store.schemaLine();
    const reports = watched.reports;
    try {
      const { ref, content } = await this.host.read(watched.ref);
      // Saved or closed meanwhile, or edited: the user was not asked about losing that edit.
      if (
        this.watched.get(id) !== watched ||
        store.model() !== before ||
        store.schemaLine() !== line
      ) {
        return;
      }
      const { model, notes } = store.kind.parse(content);
      this.take(document, { ref, content }, model);
      store.setNotice(notes.length > 0 ? notes.join(' ') : null);
      // What was read may be older than what was reported meanwhile. The new ref is watched at
      // once, so that the change is not dropped with the old one.
      if (watched.reports !== reports) {
        this.follow(document, ref);
        await this.report(document, this.watched.get(id)!);
      }
    } catch (error) {
      console.error(error);
      const reason = error instanceof Error ? error.message : String(error);
      store.setError(`"${store.name()}" could not be reloaded: ${reason}`);
    }
  }

  private follow(document: OpenDocument, ref: FileRef | null): void {
    const { id } = document;
    if (this.watched.get(id)?.ref === (ref ?? undefined)) return;
    // Another ref: the document was saved or reloaded, which answers what was asked.
    this.end(id);
    if (!ref) return;
    this.start(document, ref);
    // A restored draft whose file others have changed: the ref is new, so no watch reports it.
    if (document.store.diverged()) this.settle(id, 'changed');
  }

  private start(document: OpenDocument, ref: FileRef, gone = false): void {
    const watched: Watched = {
      ref,
      stop: this.host.watch(ref, () => void this.report(document, watched)),
      reports: 0,
      gone,
    };
    this.watched.set(document.id, watched);
  }

  private end(id: string): void {
    this.watched.get(id)?.stop();
    this.watched.delete(id);
    this.settle(id, null);
  }

  private async report(document: OpenDocument, watched: Watched): Promise<void> {
    const { id, store } = document;
    const report = ++watched.reports;
    const before = { model: store.model(), schemaLine: store.schemaLine() };
    let file: OpenedFile | null = null;
    let gone = false;
    try {
      file = await this.host.read(watched.ref);
    } catch (error) {
      gone = error instanceof HostError && error.code === 'not-found';
      // Otherwise it is there and has changed; reloading says why it cannot be read.
    }
    if (this.watched.get(id) !== watched || watched.reports !== report) return;
    watched.gone = gone;
    if (gone) {
      store.markMissing();
      this.settle(id, 'deleted');
    } else if (file && file.content === store.fileText()) {
      // The file says what the document says: there is nothing to ask.
      store.markSaved(store.model(), file.ref.name, file.ref, file.content);
    } else if (!file || !this.takeUnasked(document, watched, file, before)) {
      this.settle(id, 'changed');
    }
  }

  /**
   * Takes over `file` without asking, if nothing is lost by that: no unsaved changes, nothing typed
   * and not applied, and no edit or save since `before`, when the file was asked for. Says `false`,
   * having changed nothing, otherwise and for a file that cannot be read, e.g. one half written.
   */
  private takeUnasked(
    document: OpenDocument,
    watched: Watched,
    { ref, content }: OpenedFile,
    before: { readonly model: unknown; readonly schemaLine: string | null },
  ): boolean {
    const { id, injector, store } = document;
    const typing =
      injector.get(SourceDraft).waits(store.model()) ||
      // Only the editor of the active document has fields.
      (this.registry.activeId() === id && this.fields.waiting());
    const edited = store.model() !== before.model || store.schemaLine() !== before.schemaLine;
    if (typing || store.dirty() || edited || store.file() !== watched.ref) {
      return false;
    }
    try {
      const { model, notes } = store.kind.parse(content);
      this.take(document, { ref, content }, model);
      const reloaded = `"${ref.name}" has changed outside the editor and was reloaded.`;
      store.setNotice([reloaded, ...notes].join(' '));
    } catch (error) {
      console.warn(error);
      return false;
    }
    // At once, so that no change is reported to the watch of the old ref and dropped with it.
    this.follow(document, ref);
    return true;
  }

  /** The model of the file as one undo step, and as what is saved. */
  private take(document: OpenDocument, { ref, content }: OpenedFile, model: unknown): void {
    const { id, store } = document;
    if (store.kind.serialize(model) !== store.kind.serialize(store.model())) {
      store.takeOver(model);
    }
    store.takeOverSchemaLine(schemaLineOf(content));
    store.markSaved(store.model(), ref.name, ref, content);
    this.settle(id, null);
    this.keepSelected(document);
  }

  private keepSelected({ injector, store }: OpenDocument): void {
    const selection = injector.get(Selection);
    const ids = selection.ids();
    if (ids.length === 0) return;
    const model = store.model();
    const { elements } = store.kind.layout(model);
    const kept = ids.filter((id) => elements.has(id) || store.kind.pathOf(model, id) !== undefined);
    if (kept.length < ids.length) selection.set(kept);
  }

  private settle(id: string, change: FileChange | null): void {
    if ((this.pending().get(id) ?? null) === change) return;
    this.pending.update((pending) => {
      const next = new Map(pending);
      if (change) next.set(id, change);
      else next.delete(id);
      return next;
    });
  }
}
