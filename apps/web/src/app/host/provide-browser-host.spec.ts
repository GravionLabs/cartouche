import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  classDiagramEditor,
  DocumentRegistry,
  DRAFT_PAUSE,
  DraftStore,
  HOST,
  type Host,
  type OpenDocument,
} from '@gravionlabs/cartouche-editor';
import { appConfig } from '../app.config';

describe('leaving the page', () => {
  beforeEach(() => localStorage.clear());

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  function start(...providers: { provide: unknown; useValue: unknown }[]): DocumentRegistry {
    TestBed.configureTestingModule({ providers: [...appConfig.providers, ...providers] });
    return TestBed.inject(DocumentRegistry);
  }

  const settle = () => TestBed.inject(ApplicationRef).whenStable();

  /** Whether the browser would ask now. */
  async function asks(): Promise<boolean> {
    await settle();
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  }

  function change(document: OpenDocument): void {
    // A copy is another model, which is all that unsaved means.
    document.store.apply((model) => ({ ...(model as object) }));
  }

  it('does not ask without a changed document', async () => {
    const registry = start();
    expect(await asks()).toBe(false);

    await registry.create(classDiagramEditor);

    expect(await asks()).toBe(false);
  });

  it('asks while a document is changed, until it is saved', async () => {
    const registry = start();
    const first = await registry.create(classDiagramEditor);
    await registry.create(classDiagramEditor);

    change(first);
    expect(await asks()).toBe(true);

    first.store.markSaved(first.store.model());
    expect(await asks()).toBe(false);
  });

  it('asks until the last changed document is closed', async () => {
    const registry = start();
    const first = await registry.create(classDiagramEditor);
    const second = await registry.create(classDiagramEditor);
    change(first);
    change(second);

    registry.close(first.id);
    expect(await asks()).toBe(true);

    registry.close(second.id);
    expect(await asks()).toBe(false);
  });

  it('listens only while a document is changed', async () => {
    const add = vi.spyOn(window, 'addEventListener');
    const remove = vi.spyOn(window, 'removeEventListener');
    const listened = (spy: typeof add | typeof remove) =>
      spy.mock.calls.filter(([type]) => type === 'beforeunload').length;
    const registry = start();
    const document = await registry.create(classDiagramEditor);
    await settle();
    expect(listened(add)).toBe(0);

    change(document);
    await settle();
    expect([listened(add), listened(remove)]).toEqual([1, 0]);

    document.store.undo();
    await settle();
    expect([listened(add), listened(remove)]).toEqual([1, 1]);
  });

  it('does not ask with another host', async () => {
    const other: Partial<Host> = { abilities: new Set() };
    const registry = start({ provide: HOST, useValue: other });

    change(await registry.create(classDiagramEditor));

    expect(await asks()).toBe(false);
  });

  it('keeps writing drafts when the user stays on the page', async () => {
    const registry = start();
    TestBed.inject(DraftStore);
    const document = await registry.create(classDiagramEditor);
    vi.useFakeTimers();
    const drafts = () =>
      Object.keys(localStorage).filter((key) => key.startsWith('cartouche-draft:'));
    const pause = async () => {
      TestBed.tick();
      await vi.advanceTimersByTimeAsync(DRAFT_PAUSE);
    };

    change(document);
    TestBed.tick();
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    await pause();
    expect(drafts()).toHaveLength(1);

    document.store.markSaved(document.store.model());
    await pause();
    expect(drafts()).toEqual([]);
  });
});
