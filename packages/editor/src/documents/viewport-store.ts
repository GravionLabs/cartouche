import { DOCUMENT, effect, inject, Injectable, untracked } from '@angular/core';
import { ZOOM_LIMITS } from '../canvas/canvas-controls';
import type { FileRef } from '../host/host';
import { HOST } from '../host/host-token';
import { DeviceStorage } from './device-storage';
import { DocumentRegistry, type OpenDocument } from './document-registry';
import { DocumentView, type Viewport } from './view-state';

export const VIEWPORTS_STORAGE_KEY = 'cartouche-viewports';
/** The most viewports kept; those written longest ago are dropped first. */
export const VIEWPORT_LIMIT = 200;

/**
 * The viewports of the documents that are open again at the next start, kept on this device by the id
 * of their draft and the token of their file. They are written when a canvas is left and on
 * `pagehide`, and read only for a document that is restored; one that is opened anew is fitted. A
 * host that restores nothing makes this do nothing.
 */
@Injectable({ providedIn: 'root' })
export class ViewportStore {
  private readonly host = inject(HOST);
  private readonly storage = inject(DeviceStorage);
  private readonly registry = inject(DocumentRegistry);
  /** The token of each file; `null` while it is asked for. */
  private readonly tokens = new WeakMap<FileRef, string | null>();

  constructor() {
    if (!this.host.drafts && !this.host.fileSession) return;
    effect(() => {
      for (const document of this.registry.documents()) {
        const ref = document.store.file();
        untracked(() => this.follow(document, ref));
      }
    });
    inject(DOCUMENT).defaultView?.addEventListener('pagehide', () =>
      this.save(this.registry.documents()),
    );
  }

  /** Gives a restored document the viewport it had, if one is stored that can be read. */
  restore(
    { injector }: OpenDocument,
    draftId: string | undefined,
    token: string | undefined,
  ): void {
    const stored = read(this.storage);
    const viewport =
      viewportOf(stored.get(draftKey(draftId))) ?? viewportOf(stored.get(fileKey(token)));
    if (!viewport) return;
    const view = injector.get(DocumentView);
    view.viewport = viewport;
    view.earlier = true;
  }

  private follow(document: OpenDocument, ref: FileRef | null): void {
    document.injector.get(DocumentView).left = () => this.save([document]);
    const session = this.host.fileSession;
    if (!ref || !session || this.tokens.has(ref)) return;
    this.tokens.set(ref, null);
    // Asked for now: there is no waiting for it when the page is left.
    session.token(ref).then(
      (token) => {
        this.tokens.set(ref, token);
        if (this.registry.documents().includes(document)) this.save([document]);
      },
      (error: unknown) => {
        this.tokens.delete(ref);
        console.error(error);
      },
    );
  }

  private save(documents: readonly OpenDocument[]): void {
    const stored = read(this.storage);
    for (const { injector, store } of documents) {
      const view = injector.get(DocumentView);
      const viewport = view.live?.() ?? view.viewport;
      const ref = store.file();
      const keys = [
        // Without unsaved changes there is no draft to restore.
        store.dirty() ? draftKey(store.draftId) : undefined,
        ref ? fileKey(this.tokens.get(ref) ?? undefined) : undefined,
      ];
      for (const key of keys) {
        if (!key) continue;
        // Set anew, so that it counts as written last.
        stored.delete(key);
        if (viewport) stored.set(key, viewport);
      }
    }
    write(this.storage, [...stored].slice(-VIEWPORT_LIMIT));
  }
}

/** Empty for no id, which is the key of nothing. */
function draftKey(id: string | undefined): string {
  return id === undefined ? '' : `draft:${id}`;
}

function fileKey(token: string | undefined): string {
  return token === undefined ? '' : `file:${token}`;
}

function viewportOf(value: unknown): Viewport | undefined {
  const { scale, position } = (value ?? {}) as Partial<Viewport>;
  const { x, y } = position ?? {};
  if (!Number.isFinite(scale) || !Number.isFinite(x) || !Number.isFinite(y)) return undefined;
  if (scale! < ZOOM_LIMITS.min || scale! > ZOOM_LIMITS.max) return undefined;
  return { scale: scale!, position: { x: x!, y: y! } };
}

/** By key; empty when nothing is stored, it is damaged or the storage cannot be used. */
function read(storage: DeviceStorage): Map<string, unknown> {
  try {
    const stored: unknown = JSON.parse(storage.read(VIEWPORTS_STORAGE_KEY) ?? '{}');
    return new Map(Object.entries((stored ?? {}) as object));
  } catch {
    return new Map();
  }
}

/** Where nothing can be stored, the views hold until the page is closed. */
function write(storage: DeviceStorage, entries: readonly (readonly [string, unknown])[]): void {
  storage.write(VIEWPORTS_STORAGE_KEY, JSON.stringify(Object.fromEntries(entries)));
}
