import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { Draft, DraftStorage } from '../host/host';
import { HOST } from '../host/host-token';
import { MemoryHost } from '../host/memory-host';
import { DocumentRegistry, type OpenDocument } from './document-registry';
import type { DocumentStore } from './document-store';
import { DRAFT_PAUSE, DraftStore } from './draft-store';
import { provideEditorKinds } from './editor-kind';
import { addBox, boxEditor, boxKind, type Boxes } from './testing-kind';

// The box format has no field `kind`, so the test kind reads its files as YAML of this form.
const kind = {
  ...boxKind,
  parse: (text: string) => {
    const { title, boxes } = JSON.parse(text) as Boxes;
    if (!Array.isArray(boxes)) throw new Error('boxes must be a list');
    return { model: { title, boxes }, notes: [] };
  },
  serialize: ({ title, boxes }: Boxes) => JSON.stringify({ kind: 'boxes', title, boxes }),
};
const content = (...boxes: string[]) => kind.serialize({ title: 't', boxes });

const earlier = (id: string, text = content('x'), savedAt = '2026-01-01T10:00:00Z'): Draft => ({
  id,
  name: `${id}.boxes`,
  content: text,
  savedAt,
});

describe('DraftStore with MemoryHost', () => {
  const editor = { ...boxEditor, load: async () => ({ ...(await boxEditor.load()), kind }) };

  let host: MemoryHost;
  let storage: DraftStorage;
  let registry: DocumentRegistry;
  let drafts: DraftStore;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    host = new MemoryHost();
    storage = host.drafts!;
    TestBed.configureTestingModule({
      providers: [{ provide: HOST, useValue: host }, provideEditorKinds(editor)],
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const settle = async (time = 0) => {
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(time);
    await TestBed.inject(ApplicationRef).whenStable();
  };
  const start = async () => {
    registry = TestBed.inject(DocumentRegistry);
    drafts = TestBed.inject(DraftStore);
    await settle();
  };
  const create = async () => {
    const document = await registry.create(editor);
    await settle();
    return document;
  };
  const change = async (document: OpenDocument, box: string, time = DRAFT_PAUSE) => {
    (document.store as DocumentStore<Boxes>).apply(addBox(box));
    await settle(time);
  };
  const stored = async () => (await storage.list()) as readonly Draft[];

  it('writes a changed document after a pause, and no unchanged one', async () => {
    await start();
    const document = await create();
    await settle(DRAFT_PAUSE);
    expect(await stored()).toEqual([]);

    await change(document, 'c', DRAFT_PAUSE - 1);
    await change(document, 'd', DRAFT_PAUSE - 1);
    expect(await stored()).toEqual([]);
    await settle(1);

    expect(await stored()).toEqual([
      expect.objectContaining({
        name: 'Untitled',
        content: kind.serialize({ title: 'Untitled', boxes: ['a', 'b', 'c', 'd'] }),
      }),
    ]);
  });

  it('removes the draft once the document is saved, or undone to the saved state', async () => {
    await start();
    const document = await create();
    const store = document.store as DocumentStore<Boxes>;

    await change(document, 'c');
    store.markSaved(store.model(), 'a.boxes');
    await settle();
    expect(await stored()).toEqual([]);

    await change(document, 'd');
    expect(await stored()).toHaveLength(1);
    store.undo();
    await settle();
    expect(await stored()).toEqual([]);
  });

  it('keeps the draft while what was saved is older than the document', async () => {
    await start();
    const document = await create();
    const store = document.store as DocumentStore<Boxes>;
    await change(document, 'c');
    const written = store.model();
    await change(document, 'd');

    store.markSaved(written, 'a.boxes');
    await settle(DRAFT_PAUSE);

    expect((await stored())[0]?.content).toContain('"d"');
  });

  it('removes the draft of a closed document, also before it was written', async () => {
    await start();
    const [first, second] = [await create(), await create()];
    await change(first, 'c');
    await change(second, 'c', 0);

    registry.close(first.id);
    registry.close(second.id);
    await settle(DRAFT_PAUSE);

    expect(await stored()).toEqual([]);
  });

  it('writes what waits for the pause when the page is left', async () => {
    await start();
    await change(await create(), 'c', 0);

    window.dispatchEvent(new Event('pagehide'));
    await settle();

    expect(await stored()).toHaveLength(1);
  });

  it('shows a failed write, leaves editing alone and writes again after the next change', async () => {
    await start();
    const document = await create();
    host.failNextDraftWrite('no-space');

    await change(document, 'c');
    expect(drafts.messages()).toEqual([
      'The draft of "Untitled" could not be written: The write failed: no-space.',
    ]);
    expect(document.store.error()).toBeNull();

    await change(document, 'd');
    expect(drafts.messages()).toEqual([]);
    expect(await stored()).toHaveLength(1);
  });

  it('lists the drafts of an earlier session, the newest first', async () => {
    await storage.write(earlier('old'));
    await storage.write(earlier('new', content(), '2026-02-01T10:00:00Z'));
    await start();

    expect(drafts.found().map((draft) => draft.id)).toEqual(['new', 'old']);
  });

  it('restores a draft as unsaved and keeps it until the document is saved', async () => {
    await storage.write(earlier('one'));
    await start();

    await drafts.restore(drafts.found()[0] as Draft);
    await settle(DRAFT_PAUSE);

    const { store } = registry.active()!;
    expect(store.name()).toBe('one.boxes');
    expect(store.dirty()).toBe(true);
    expect(drafts.found()).toEqual([]);
    expect(await stored()).toEqual([earlier('one')]);

    (store as DocumentStore<Boxes>).markSaved(store.model() as Boxes, 'one.boxes');
    await settle();
    expect(await stored()).toEqual([]);
  });

  it('gives new documents drafts of their own, beside those of an earlier session', async () => {
    await storage.write(earlier('one'));
    await start();

    await change(await create(), 'c');

    expect(await stored()).toHaveLength(2);
  });

  it('discards a draft', async () => {
    await storage.write(earlier('one'));
    await storage.write(earlier('two'));
    await start();

    await drafts.discard(drafts.found()[0]!);

    expect(drafts.found().map((draft) => draft.id)).toEqual(['two']);
    expect((await stored()).map((draft) => draft.id)).toEqual(['two']);
  });

  it('reports a draft that cannot be read and restores the others', async () => {
    host.breakDraft('broken');
    await storage.write(earlier('invalid', '{"kind":"boxes"}'));
    await storage.write(earlier('good'));
    await start();
    expect(drafts.found()).toContainEqual({ id: 'broken', error: 'The draft is damaged.' });

    await drafts.restoreAll();

    expect(registry.documents().map((document) => document.store.name())).toEqual(['good.boxes']);
    expect(drafts.found().map((draft) => draft.id)).toEqual(['invalid', 'broken']);
    expect(drafts.messages()).toEqual([
      'The draft of "invalid.boxes" could not be restored: boxes must be a list',
    ]);
    expect(await stored()).toHaveLength(3);

    await drafts.discardAll();
    expect(drafts.found()).toEqual([]);
    expect(drafts.messages()).toEqual([]);
    expect((await stored()).map((draft) => draft.id)).toEqual(['good']);
  });

  it('reports drafts that cannot be listed', async () => {
    vi.spyOn(storage, 'list').mockRejectedValue(new Error('blocked'));
    await start();

    expect(drafts.messages()).toEqual(['The drafts could not be read: blocked']);
  });

  it('does nothing with a host without drafts', async () => {
    TestBed.overrideProvider(HOST, { useValue: new MemoryHost({ abilities: ['files'] }) });
    await start();

    await change(await create(), 'c');

    expect(drafts.found()).toEqual([]);
    expect(drafts.messages()).toEqual([]);
  });
});
