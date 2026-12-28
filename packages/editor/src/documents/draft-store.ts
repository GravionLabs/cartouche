// The banner and the recovery started from Ariadne (https://github.com/GravionLabs/ariadne):
// apps/web/src/app/storage/draft-recovery.ts at commit 58d8016.

import { computed, DOCUMENT, effect, inject, Injectable, signal, untracked } from '@angular/core';
import type { Draft, FileRef, OpenedFile, StoredDraft } from '../host/host';
import { HOST } from '../host/host-token';
import { DocumentRegistry, type OpenDocument } from './document-registry';
import { EDITOR_KINDS } from './editor-kind';
import { ChunkError, loadReader } from './load-reader';
import { ViewportStore } from './viewport-store';

/** The pause after a change before the draft is written, in milliseconds. */
export const DRAFT_PAUSE = 1000;

interface Tracked {
  readonly draftId: string;
  /** Sorts the drafts as the documents were opened. */
  readonly order: number;
  /** When the document was last in front. */
  shownAt?: number;
  /** The name of the file the document had, also in an earlier session. */
  file?: string;
  /** The ref and the text of the file as the draft was last scheduled with them. */
  ref: FileRef | null;
  base: string | null;
  /** The schema line the draft was last scheduled with. */
  schemaLine: string | null;
  /** The token and the text of a draft that was reopened without its file. */
  unbound?: Pick<Draft, 'token' | 'base'>;
  /** The notice that it was reopened without its file, until it is saved. */
  told?: string;
  /** The model the draft was last scheduled for. */
  model: unknown;
  /** A write of the draft is waiting for the pause. */
  timer?: ReturnType<typeof setTimeout>;
  /** There is a draft, or one is on its way. */
  stored: boolean;
  /** The draft as last written or read. */
  last?: Draft;
}

/** A draft that could not be opened again. */
export interface FailedDraft {
  readonly id: string;
  readonly name?: string;
  readonly error: string;
  /** What is stored, to download. */
  readonly content?: string;
  /** Set when trying again may open it: then nothing is wrong with the draft itself. */
  readonly retry?: Draft;
}

/**
 * The drafts of the unsaved documents, kept by the `Host`. A changed document is written after a
 * pause; its draft is removed once it has no unsaved changes, as after saving, or is closed. The
 * drafts of an earlier session are opened again at the start, except those another window has. A
 * host without the ability `drafts` makes this do nothing.
 *
 * A reopened document has the viewport it was left with ({@link ViewportStore}).
 *
 * With the ability `file-session` a draft also holds the token of its file and the file's text it is
 * based on. The reopened document is bound to that file again; if the file holds another text by now,
 * the document is marked as diverged from it.
 */
@Injectable({ providedIn: 'root' })
export class DraftStore {
  private readonly host = inject(HOST);
  private readonly storage = this.host.drafts;
  private readonly registry = inject(DocumentRegistry);
  private readonly kinds = inject(EDITOR_KINDS);
  private readonly viewports = inject(ViewportStore);
  /** By the id of the document. */
  private readonly tracked = new Map<string, Tracked>();
  /** One write or removal after the other, so that a late write never brings a draft back. */
  private queue = Promise.resolve();
  private lastStamp = 0;
  private activeId: string | null = null;
  /** The token of each file that was asked for, or the answer on its way. */
  private readonly tokens = new WeakMap<
    FileRef,
    string | undefined | Promise<string | undefined>
  >();

  private readonly done = signal(!this.storage);
  /** Whether the drafts of an earlier session are open, as far as they can be. */
  readonly ready = this.done.asReadonly();
  private readonly count = signal(0);
  /** How many documents were opened again, until the message about it is closed. */
  readonly reopened = this.count.asReadonly();
  private readonly unopened = signal<readonly FailedDraft[]>([]);
  readonly failed = this.unopened.asReadonly();
  /** Whether a failed draft can be downloaded. */
  readonly canDownload = this.host.abilities.has('files');

  /** By the id of the draft. */
  private readonly failures = signal<ReadonlyMap<string, string>>(new Map());
  /** What could not be done with drafts. */
  readonly messages = computed(() => [...this.failures().values()]);

  /** Settles with {@link ready}. */
  readonly loaded: Promise<void>;

  constructor() {
    if (!this.storage) {
      this.loaded = Promise.resolve();
      return;
    }
    this.loaded = this.load();
    effect(() => {
      const documents = this.registry.documents();
      const activeId = this.registry.activeId();
      for (const document of documents) this.follow(document);
      untracked(() => {
        this.forgetClosed(documents);
        this.front(activeId);
      });
    });
    // The page may be gone before the pause is over.
    inject(DOCUMENT).defaultView?.addEventListener('pagehide', () => this.flush());
  }

  /** Writes the drafts that are still waiting for the pause. */
  flush(): void {
    for (const document of this.registry.documents()) {
      const tracked = this.tracked.get(document.id);
      if (tracked?.timer !== undefined) this.write(document, tracked);
    }
  }

  dismissReopened(): void {
    this.count.set(0);
  }

  /** Tries again to open a draft that failed for another reason than what it holds. */
  async retry(failed: FailedDraft): Promise<void> {
    if (!failed.retry || !this.unopened().includes(failed)) return;
    this.drop(failed);
    await this.reopen([failed.retry]);
  }

  /** Saves what is stored of a failed draft as a file; the draft stays. */
  async download({ id, name, content }: FailedDraft): Promise<void> {
    if (content === undefined) return;
    const file = name ?? 'draft';
    try {
      await this.host.exportFiles([
        {
          name: /\.(ya?ml|json)$/i.test(file) ? file : `${file}.yaml`,
          mediaType: 'application/yaml',
          content,
        },
      ]);
      this.succeeded(id);
    } catch (error) {
      this.fail(id, 'The draft could not be downloaded', error);
    }
  }

  /** Removes a draft the user does not want to keep. */
  async delete(failed: FailedDraft): Promise<void> {
    this.drop(failed);
    await this.enqueue(async () => {
      try {
        await this.storage?.remove(failed.id);
        this.storage?.release(failed.id);
        this.succeeded(failed.id);
      } catch (error) {
        this.unopened.update((drafts) => [...drafts, failed]);
        this.fail(failed.id, 'The draft could not be deleted', error);
      }
    });
  }

  private async load(): Promise<void> {
    try {
      const drafts = await this.claimed();
      const readable: Draft[] = [];
      for (const draft of drafts) {
        if ('error' in draft) this.unopened.update((failed) => [...failed, draft]);
        else readable.push(draft);
      }
      await this.reopen(readable);
    } catch (error) {
      this.fail('', 'The drafts could not be read', error);
    } finally {
      this.done.set(true);
    }
  }

  /** The drafts no other window has, which are this one's from now on. */
  private async claimed(): Promise<readonly StoredDraft[]> {
    const storage = this.storage!;
    const found = await storage.list();
    const mine = new Set<string>();
    await Promise.all(
      found.map(async ({ id }) => {
        if (await storage.claim(id)) mine.add(id);
      }),
    );
    if (mine.size === 0) return [];
    // Read again: the window that had a draft may have removed it before it let go.
    return (await storage.list()).filter((draft) => mine.has(draft.id));
  }

  /** Opens the drafts as unsaved documents, all at once and in their order. */
  private async reopen(drafts: readonly Draft[]): Promise<void> {
    if (drafts.length === 0) return;
    let read: Awaited<ReturnType<typeof loadReader>>;
    try {
      read = await loadReader(this.kinds);
    } catch (error) {
      if (!(error instanceof ChunkError)) throw error;
      for (const draft of drafts) this.refuse(draft, error, draft);
      return;
    }
    const sorted = [...drafts].sort((a, b) => orderOf(a) - orderOf(b));
    const files = await Promise.all(sorted.map((draft) => this.fileOf(draft)));
    // What was opened in the meantime, such as by a link, stays in front.
    const shown = this.registry.activeId();
    let front: { readonly id: string; readonly shownAt: number } | undefined;
    let count = 0;
    for (const [at, draft] of sorted.entries()) {
      try {
        const { module, model, schemaLine } = read(draft.content);
        // A file has one tab: one that is open already stays with that.
        const file = this.isOpen(files[at]?.ref) ? undefined : files[at];
        const { token, base } = draft;
        const opened = this.registry.openLoaded(
          module,
          {
            model,
            name: draft.name,
            unsaved: true,
            draftId: draft.id,
            base,
            schemaLine,
            ...(file && { file: file.ref, diverged: file.content !== base }),
          },
          true,
        );
        const { id } = opened;
        this.viewports.restore(opened, draft.id, token);
        this.tracked.set(id, {
          draftId: draft.id,
          order: orderOf(draft),
          shownAt: draft.shownAt,
          file: draft.file,
          ref: file?.ref ?? null,
          base: base ?? null,
          schemaLine,
          ...(!file && { unbound: { token, base } }),
          model,
          stored: true,
          last: draft,
          told: file || draft.file === undefined ? undefined : this.tell(id, draft.name),
        });
        if (file) this.tokens.set(file.ref, token);
        const shownAt = draft.shownAt ?? 0;
        if (!front || shownAt > front.shownAt) front = { id, shownAt };
        this.lastStamp = Math.max(this.lastStamp, shownAt, orderOf(draft));
        count++;
      } catch (error) {
        this.refuse(draft, error);
      }
    }
    const active = shown ?? front?.id;
    if (active !== undefined) this.registry.activate(active, true);
    this.count.update((reopened) => reopened + count);
  }

  /** The file of a draft as it is now; `undefined` if the draft cannot be bound to it. */
  private async fileOf({ token, base }: Draft): Promise<OpenedFile | undefined> {
    if (token === undefined || base === undefined) return undefined;
    try {
      return await this.host.fileSession?.open(token);
    } catch (error) {
      console.warn(error);
      return undefined;
    }
  }

  private isOpen(ref: FileRef | undefined): boolean {
    const key = ref?.key;
    if (key === undefined) return false;
    return this.registry.documents().some(({ store }) => store.file()?.key === key);
  }

  private tell(id: string, name: string): string {
    const notice = `"${name}" was reopened without its file. Save asks for the place again.`;
    this.registry
      .documents()
      .find((document) => document.id === id)
      ?.store.setNotice(notice);
    return notice;
  }

  private refuse(draft: Draft, error: unknown, retry?: Draft): void {
    console.error(error);
    const { id, name, content } = draft;
    const reason = error instanceof Error ? error.message : String(error);
    this.unopened.update((failed) => [...failed, { id, name, content, error: reason, retry }]);
  }

  private drop(failed: FailedDraft): void {
    this.unopened.update((drafts) => drafts.filter((draft) => draft !== failed));
  }

  /** Increasing, also within one millisecond. */
  private stamp(): number {
    this.lastStamp = Math.max(Date.now(), this.lastStamp + 1);
    return this.lastStamp;
  }

  /** Reads the signals of a document, so that the effect runs again when they change. */
  private follow(document: OpenDocument): void {
    const { store } = document;
    const model = store.model();
    const dirty = store.dirty();
    const pristine = store.pristine();
    const file = store.file();
    const base = store.base();
    const schemaLine = store.schemaLine();
    store.name();
    untracked(() => {
      let tracked = this.tracked.get(document.id);
      if (!tracked) {
        tracked = {
          draftId: store.draftId,
          order: this.stamp(),
          model: undefined,
          ref: null,
          base: null,
          schemaLine: null,
          stored: false,
        };
        this.tracked.set(document.id, tracked);
        // Before there is a draft, so that no other window takes it for one left behind.
        void this.storage!.claim(tracked.draftId).catch((error) => console.error(error));
      }
      if (file) tracked.file = file.name;
      // Saved, also when it was edited while the file was written. Another notice stays.
      if (tracked.told !== undefined && (file || !dirty)) {
        if (store.notice() === tracked.told) store.setNotice(null);
        tracked.told = undefined;
      }
      if (!dirty) this.remove(tracked);
      else if (
        // Also after a save that left changes: the draft is then based on another text.
        (tracked.model !== model ||
          tracked.schemaLine !== schemaLine ||
          tracked.ref !== file ||
          tracked.base !== base) &&
        (tracked.stored || !pristine)
      ) {
        this.schedule(document, tracked);
      }
    });
  }

  /** Notes in the draft of the document shown that it is in front. */
  private front(activeId: string | null): void {
    if (activeId === this.activeId) return;
    this.activeId = activeId;
    const tracked = activeId === null ? undefined : this.tracked.get(activeId);
    if (!tracked) return;
    tracked.shownAt = this.stamp();
    if (!tracked.stored) return;
    void this.enqueue(async () => {
      const { last, shownAt } = tracked;
      // Removed in the meantime, or not written yet: then the write brings it along.
      if (!tracked.stored || !last) return;
      await this.put(tracked, { ...last, shownAt }, last.name);
    });
  }

  private schedule(document: OpenDocument, tracked: Tracked): void {
    clearTimeout(tracked.timer);
    tracked.model = document.store.model();
    tracked.ref = document.store.file();
    tracked.base = document.store.base();
    tracked.schemaLine = document.store.schemaLine();
    tracked.stored = true;
    // Asked for now, so that a write when the page is left does not wait for the answer.
    if (tracked.ref && tracked.base !== null) void this.tokenOf(tracked.ref);
    tracked.timer = setTimeout(() => this.write(document, tracked), DRAFT_PAUSE);
  }

  private write({ store }: OpenDocument, tracked: Tracked): void {
    clearTimeout(tracked.timer);
    tracked.timer = undefined;
    const name = store.name();
    void this.enqueue(async () => {
      // Read together with the model, before anything is waited for.
      const ref = store.file();
      const base = store.base();
      let content: string;
      try {
        content = store.fileText();
      } catch (error) {
        this.fail(tracked.draftId, `The draft of "${name}" could not be written`, error);
        return;
      }
      const { draftId: id, order, shownAt, file } = tracked;
      const savedAt = new Date().toISOString();
      const binding = await this.bindingOf(tracked, ref, base);
      await this.put(
        tracked,
        {
          id,
          name,
          content,
          savedAt,
          order,
          ...(shownAt && { shownAt }),
          ...(file && { file }),
          ...binding,
        },
        name,
      );
    });
  }

  /** What binds a draft to its file in a later run; nothing where the host cannot. */
  private async bindingOf(
    { unbound }: Tracked,
    ref: FileRef | null,
    base: string | null,
  ): Promise<Pick<Draft, 'token' | 'base'>> {
    // Without a file, what an earlier write bound stays.
    if (!ref) return unbound?.token !== undefined && unbound.base !== undefined ? unbound : {};
    if (base === null) return {};
    const token = await this.tokenOf(ref);
    return token === undefined ? {} : { token, base };
  }

  private tokenOf(ref: FileRef): string | undefined | Promise<string | undefined> {
    const storage = this.host.fileSession;
    if (!storage || this.tokens.has(ref)) return this.tokens.get(ref);
    const asked = storage.token(ref).then(
      (token) => {
        this.tokens.set(ref, token);
        return token;
      },
      (error: unknown) => {
        console.error(error);
        // Asked again with the next write.
        this.tokens.delete(ref);
        return undefined;
      },
    );
    this.tokens.set(ref, asked);
    return asked;
  }

  private async put(tracked: Tracked, draft: Draft, name: string): Promise<void> {
    try {
      await this.storage!.write(draft);
      tracked.last = draft;
      this.succeeded(draft.id);
    } catch (error) {
      this.fail(draft.id, `The draft of "${name}" could not be written`, error);
    }
  }

  private remove(tracked: Tracked): void {
    clearTimeout(tracked.timer);
    tracked.timer = undefined;
    tracked.model = undefined;
    if (!tracked.stored) return;
    tracked.stored = false;
    tracked.last = undefined;
    void this.enqueue(async () => {
      try {
        await this.storage!.remove(tracked.draftId);
        this.succeeded(tracked.draftId);
      } catch (error) {
        this.fail(tracked.draftId, 'The draft could not be removed', error);
      }
    });
  }

  private forgetClosed(documents: readonly OpenDocument[]): void {
    const open = new Set(documents.map((document) => document.id));
    for (const [id, tracked] of this.tracked) {
      if (open.has(id)) continue;
      this.remove(tracked);
      this.tracked.delete(id);
      // After the removal, so that another window finds no draft to open.
      void this.enqueue(async () => this.storage!.release(tracked.draftId));
    }
  }

  private enqueue(operation: () => Promise<void>): Promise<void> {
    this.queue = this.queue.then(operation);
    return this.queue;
  }

  private fail(id: string, what: string, error: unknown): void {
    console.error(error);
    const reason = error instanceof Error ? error.message : String(error);
    this.failures.update((failures) => new Map(failures).set(id, `${what}: ${reason}`));
  }

  private succeeded(id: string): void {
    if (!this.failures().has(id)) return;
    this.failures.update((failures) => {
      const rest = new Map(failures);
      rest.delete(id);
      return rest;
    });
  }
}

/** A draft written before drafts had an order goes by the time it was written. */
function orderOf({ order, savedAt }: Draft): number {
  return order ?? (Date.parse(savedAt) || 0);
}
