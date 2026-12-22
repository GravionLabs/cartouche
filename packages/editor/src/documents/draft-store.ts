// The banner and the recovery follow Ariadne (https://github.com/GravionLabs/ariadne):
// apps/web/src/app/storage/draft-recovery.ts at commit 58d8016.

import { computed, DOCUMENT, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { createKindRegistry, openDocument } from '@gravionlabs/cartouche-format';
import type { Draft, StoredDraft } from '../host/host';
import { HOST } from '../host/host-token';
import { DocumentRegistry, type OpenDocument } from './document-registry';
import { EDITOR_KINDS } from './editor-kind';

/** The pause after a change before the draft is written, in milliseconds. */
export const DRAFT_PAUSE = 1000;

interface Tracked {
  readonly draftId: string;
  /** The model the draft was last scheduled for. */
  model: unknown;
  /** A write of the draft is waiting for the pause. */
  timer?: ReturnType<typeof setTimeout>;
  /** There is a draft, or one is on its way. */
  stored: boolean;
}

/**
 * The drafts of the unsaved documents, kept by the `Host`. A changed document is written after a
 * pause; its draft is removed once it has no unsaved changes, as after saving, or is closed. The
 * drafts found at the start are offered until they are restored or discarded. A host without the
 * ability `drafts` makes this do nothing.
 */
@Injectable({ providedIn: 'root' })
export class DraftStore {
  private readonly storage = inject(HOST).drafts;
  private readonly registry = inject(DocumentRegistry);
  private readonly kinds = inject(EDITOR_KINDS);
  /** By the id of the document. */
  private readonly tracked = new Map<string, Tracked>();
  /** One write or removal after the other, so that a late write never brings a draft back. */
  private queue = Promise.resolve();

  private readonly offered = signal<readonly StoredDraft[]>([]);
  /** The drafts of an earlier session, the newest first. */
  readonly found = this.offered.asReadonly();

  /** By the id of the draft. */
  private readonly failures = signal<ReadonlyMap<string, string>>(new Map());
  /** What could not be done with drafts. */
  readonly messages = computed(() => [...this.failures().values()]);

  constructor() {
    if (!this.storage) return;
    void this.load();
    effect(() => {
      const documents = this.registry.documents();
      for (const document of documents) this.follow(document);
      untracked(() => this.forgetClosed(documents));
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

  /**
   * Opens a draft as an unsaved document, which keeps the draft until it is saved or closed. A draft
   * that cannot be opened is reported and stays in the list.
   */
  async restore(draft: Draft): Promise<void> {
    if (!this.offered().includes(draft)) return;
    this.drop(draft.id);
    try {
      const registry = createKindRegistry(this.kinds.map(({ kind }) => kind));
      const { kind, model } = openDocument(draft.content, registry);
      const editor = this.kinds.find((candidate) => candidate.kind === kind)!;
      await this.registry.open(editor, {
        model,
        name: draft.name,
        unsaved: true,
        draftId: draft.id,
      });
      this.succeeded(draft.id);
    } catch (error) {
      this.offer([draft]);
      this.failed(draft.id, `The draft of "${draft.name}" could not be restored`, error);
    }
  }

  async discard(draft: StoredDraft): Promise<void> {
    this.drop(draft.id);
    await this.enqueue(async () => {
      try {
        await this.storage?.remove(draft.id);
        this.succeeded(draft.id);
      } catch (error) {
        this.offer([draft]);
        this.failed(draft.id, 'The draft could not be discarded', error);
      }
    });
  }

  async restoreAll(): Promise<void> {
    for (const draft of this.found()) if (!('error' in draft)) await this.restore(draft);
  }

  async discardAll(): Promise<void> {
    await Promise.all(this.found().map((draft) => this.discard(draft)));
  }

  private async load(): Promise<void> {
    try {
      this.offer(await this.storage!.list());
    } catch (error) {
      this.failed('', 'The drafts could not be read', error);
    }
  }

  private offer(drafts: readonly StoredDraft[]): void {
    const time = (draft: StoredDraft) => ('error' in draft ? '' : draft.savedAt);
    this.offered.update((offered) =>
      [...offered, ...drafts].sort((a, b) => time(b).localeCompare(time(a))),
    );
  }

  private drop(id: string): void {
    this.offered.update((offered) => offered.filter((draft) => draft.id !== id));
  }

  /** Reads the signals of a document, so that the effect runs again when they change. */
  private follow(document: OpenDocument): void {
    const { store } = document;
    const model = store.model();
    const dirty = store.dirty();
    store.name();
    untracked(() => {
      let tracked = this.tracked.get(document.id);
      if (!tracked) {
        // A restored document starts with the draft it came from, which needs no new write.
        const { draftId, restored } = store;
        tracked = { draftId, model: restored ? model : undefined, stored: restored };
        this.tracked.set(document.id, tracked);
      }
      if (!dirty) this.remove(tracked);
      else if (tracked.model !== model) this.schedule(document, tracked);
    });
  }

  private schedule(document: OpenDocument, tracked: Tracked): void {
    clearTimeout(tracked.timer);
    tracked.model = document.store.model();
    tracked.stored = true;
    tracked.timer = setTimeout(() => this.write(document, tracked), DRAFT_PAUSE);
  }

  private write({ store }: OpenDocument, tracked: Tracked): void {
    clearTimeout(tracked.timer);
    tracked.timer = undefined;
    const name = store.name();
    void this.enqueue(async () => {
      try {
        await this.storage!.write({
          id: tracked.draftId,
          name,
          content: store.kind.serialize(store.model()),
          savedAt: new Date().toISOString(),
        });
        this.succeeded(tracked.draftId);
      } catch (error) {
        this.failed(tracked.draftId, `The draft of "${name}" could not be written`, error);
      }
    });
  }

  private remove(tracked: Tracked): void {
    clearTimeout(tracked.timer);
    tracked.timer = undefined;
    tracked.model = undefined;
    if (!tracked.stored) return;
    tracked.stored = false;
    void this.enqueue(async () => {
      try {
        await this.storage!.remove(tracked.draftId);
        this.succeeded(tracked.draftId);
      } catch (error) {
        this.failed(tracked.draftId, 'The draft could not be removed', error);
      }
    });
  }

  private forgetClosed(documents: readonly OpenDocument[]): void {
    const open = new Set(documents.map((document) => document.id));
    for (const [id, tracked] of this.tracked) {
      if (open.has(id)) continue;
      this.remove(tracked);
      this.tracked.delete(id);
    }
  }

  private enqueue(operation: () => Promise<void>): Promise<void> {
    this.queue = this.queue.then(operation);
    return this.queue;
  }

  private failed(id: string, what: string, error: unknown): void {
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
