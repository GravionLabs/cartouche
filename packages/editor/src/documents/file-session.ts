import { effect, inject, Injectable, signal, untracked } from '@angular/core';
import type { FileSessionStorage, FileRef, OpenedFile, StoredFileSession } from '../host/host';
import { HOST } from '../host/host-token';
import { DocumentRegistry, type OpenDocument } from './document-registry';
import { DraftStore } from './draft-store';
import { EDITOR_KINDS } from './editor-kind';
import { loadReader } from './load-reader';
import { ViewportStore } from './viewport-store';

/** What of one tab is stored. */
interface Tab {
  readonly ref: FileRef;
  readonly draft?: string;
  readonly active: boolean;
}

/**
 * The file tabs, kept by the `Host` for the next start: which files are open, their order and the one
 * in front, stored on each change. At the start the files of the earlier run are opened again, after
 * the drafts and without those a draft holds, each with the viewport it was left with. A host without the ability `file-session` makes this do
 * nothing.
 */
@Injectable({ providedIn: 'root' })
export class FileSessionStore {
  private readonly storage = inject(HOST).fileSession;
  private readonly registry = inject(DocumentRegistry);
  private readonly drafts = inject(DraftStore);
  private readonly kinds = inject(EDITOR_KINDS);
  private readonly viewports = inject(ViewportStore);

  /** Nothing is stored before the earlier files are open: a part of them would replace all. */
  private readonly done = signal(false);
  /** One write after the other, so that the last one is what stays. */
  private queue = Promise.resolve();
  private stored: string | undefined;

  /** Settles when the earlier files are open: why some could not be, or `null`. */
  readonly restored: Promise<string | null>;

  constructor() {
    const storage = this.storage;
    if (!storage) {
      this.restored = Promise.resolve(null);
      return;
    }
    this.restored = this.restore(storage).finally(() => this.done.set(true));
    effect(() => {
      if (!this.done()) return;
      const activeId = this.registry.activeId();
      const tabs = this.registry.documents().flatMap(({ id, store }): Tab[] => {
        const ref = store.file();
        if (!ref) return [];
        const draft = store.dirty() ? store.draftId : undefined;
        return [{ ref, draft, active: id === activeId }];
      });
      untracked(() => this.store(storage, tabs));
    });
  }

  private store(storage: FileSessionStorage, tabs: readonly Tab[]): void {
    // A save gives a file a new ref, which is the same tab still. A new name is another token.
    const state = JSON.stringify(
      tabs.map(({ ref, draft, active }) => [ref.key, ref.name, draft, active]),
    );
    if (state === this.stored) return;
    this.stored = state;
    this.queue = this.queue.then(async () => {
      try {
        const tokens = await Promise.all(tabs.map(({ ref }) => storage.token(ref)));
        await storage.write(
          tabs.map(({ draft }, at) => ({
            token: tokens[at]!,
            ...(draft !== undefined && { draft }),
          })),
          tokens[tabs.findIndex(({ active }) => active)] ?? null,
        );
      } catch (error) {
        // The next change writes all again.
        this.stored = undefined;
        console.error(error);
      }
    });
  }

  private async restore(storage: FileSessionStorage): Promise<string | null> {
    try {
      await this.drafts.loaded;
      return await this.reopen(storage, await storage.read());
    } catch (error) {
      console.error(error);
      return `The files of the last session could not be opened: ${reason(error)}`;
    }
  }

  /**
   * Opens the files in their order; they are read all at once. A document the user chose meanwhile
   * stays in front, such as a file the app was started with.
   */
  private async reopen(
    storage: FileSessionStorage,
    { files, active }: StoredFileSession,
  ): Promise<string | null> {
    const heldBy = (draft: string | undefined) =>
      draft === undefined
        ? undefined
        : this.registry.documents().find(({ store }) => store.draftId === draft);
    const reading = files.map((file) => {
      if (heldBy(file.draft)) return undefined;
      const read = storage.open(file.token);
      // Handled when its turn comes.
      read.catch(() => {});
      return read;
    });
    const ids: string[] = [];
    const failures: string[] = [];
    let front: string | undefined;
    for (const [at, file] of files.entries()) {
      try {
        const read = reading[at];
        const document = read ? await this.open(await read, file.token) : heldBy(file.draft);
        if (!document) continue;
        ids.push(document.id);
        if (file.token === active) front = document.id;
      } catch (error) {
        console.error(error);
        failures.push(`"${file.name}" (${reason(error)})`);
      }
    }
    this.registry.arrange(ids);
    if (front !== undefined && this.registry.chosen === 0) this.registry.activate(front, true);
    return failures.length === 0
      ? null
      : `Not opened again from the last session: ${failures.join(', ')}`;
  }

  /** The document of the file; the one that is open already, if there is one. */
  private async open({ ref, content }: OpenedFile, token: string): Promise<OpenDocument> {
    const shown = () =>
      ref.key === undefined
        ? undefined
        : this.registry.documents().find(({ store }) => store.file()?.key === ref.key);
    const open = shown();
    if (open) return open;
    const { editor, model, notes, schemaLine } = (await loadReader(this.kinds))(content);
    const module = await editor.load();
    // The user may have opened it in the meantime.
    const meanwhile = shown();
    if (meanwhile) return meanwhile;
    const document = this.registry.openLoaded(
      module,
      { model, name: ref.name, file: ref, base: content, schemaLine },
      true,
    );
    this.viewports.restore(document, undefined, token);
    if (notes.length > 0) document.store.setNotice(notes.join(' '));
    return document;
  }
}

function reason(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
