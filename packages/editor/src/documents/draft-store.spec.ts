import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { Draft, DraftStorage } from '../host/host';
import { HOST } from '../host/host-token';
import { MemoryHost } from '../host/memory-host';
import { DocumentFiles } from '../shell/document-files';
import { DocumentRegistry, type OpenDocument } from './document-registry';
import type { DocumentStore } from './document-store';
import { DRAFT_PAUSE, DraftStore } from './draft-store';
import { provideEditorKinds } from './editor-kind';
import { FileWatch } from './file-watch';
import { addBox, boxEditor, boxKind, type Boxes } from './testing-kind';
import { DocumentView, type Viewport } from './view-state';
import { VIEWPORT_LIMIT, VIEWPORTS_STORAGE_KEY } from './viewport-store';
import { MemoryStorage, provideMemoryStorage } from '../testing/memory-storage';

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

  let device: MemoryStorage;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    device = new MemoryStorage();
    host = new MemoryHost();
    storage = host.drafts!;
    TestBed.configureTestingModule({
      providers: [
        provideMemoryStorage(device),
        { provide: HOST, useValue: host },
        provideEditorKinds(editor),
      ],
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
    // The kinds are loaded for the drafts, which takes a few turns.
    await vi.waitFor(() => expect(drafts.ready()).toBe(true));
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

  /** Another program on the same storage, after this window is closed or beside it. */
  const restart = async ({ close = true } = {}) => {
    const previous = TestBed.inject(HOST) as MemoryHost;
    if (close) previous.closeWindow();
    const next = new MemoryHost({ windowOf: previous });
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideMemoryStorage(device),
        { provide: HOST, useValue: next },
        provideEditorKinds(editor),
      ],
    });
    await start();
    const opened = registry;
    return {
      host: next,
      registry: opened,
      drafts,
      names: () => opened.documents().map((document) => document.store.name()),
      front: () => opened.active()?.store.name(),
    };
  };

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

  const names = () => registry.documents().map((document) => document.store.name());
  const front = () => registry.active()?.store.name();

  it('opens the drafts of an earlier session as unsaved documents, in their order', async () => {
    await storage.write({ ...earlier('second'), order: 2, shownAt: 9 });
    await storage.write({ ...earlier('third'), order: 3, shownAt: 7 });
    await storage.write({ ...earlier('first'), order: 1 });
    await start();

    expect(drafts.ready()).toBe(true);
    expect(names()).toEqual(['first.boxes', 'second.boxes', 'third.boxes']);
    expect(registry.documents().every((document) => document.store.dirty())).toBe(true);
    expect(front()).toBe('second.boxes');
    expect(drafts.reopened()).toBe(3);
    expect(host.questions).toEqual([]);

    drafts.dismissReopened();
    expect(drafts.reopened()).toBe(0);
  });

  it('brings back the order and the tab in front of what was there', async () => {
    await start();
    const [a, b, c] = [await create(), await create(), await create()];
    // Written in another order than the tabs have.
    for (const document of [c, a, b]) await change(document, 'c');
    registry.activate(b.id);
    await settle();

    const later = await restart();

    expect(later.names()).toEqual(['Untitled', 'Untitled 2', 'Untitled 3']);
    expect(later.front()).toBe('Untitled 2');
  });

  it('leaves what was opened in the meantime in front', async () => {
    await storage.write(earlier('one'));
    registry = TestBed.inject(DocumentRegistry);
    const module = await editor.load();
    registry.openLoaded(module, { model: module.kind.create('New'), name: 'New' });

    await start();

    expect(names()).toEqual(['New', 'one.boxes']);
    expect(front()).toBe('New');
  });

  it('keeps the draft of a reopened document until it is saved', async () => {
    await storage.write(earlier('one'));
    await start();
    await settle(DRAFT_PAUSE);
    const { store } = registry.active()!;
    expect(await stored()).toEqual([expect.objectContaining(earlier('one'))]);

    (store as DocumentStore<Boxes>).markSaved(store.model() as Boxes, 'one.boxes');
    await settle();
    expect(await stored()).toEqual([]);
  });

  it('removes the draft of a reopened document that is closed', async () => {
    await storage.write(earlier('one'));
    await start();

    registry.close(registry.active()!.id);
    await settle();

    expect(await stored()).toEqual([]);
  });

  it('says that Save asks for the place again, for a document that had a file', async () => {
    await start();
    const document = await create();
    await change(document, 'c');
    (document.store as DocumentStore<Boxes>).markSaved(
      (document.store as DocumentStore<Boxes>).model(),
      'a.boxes',
      { name: 'a.boxes' },
    );
    await change(document, 'd');
    const message = '"a.boxes" was reopened without its file. Save asks for the place again.';

    // Also after the next start, when the reopened one has changed again.
    const second = await restart();
    expect(second.registry.active()!.store.notice()).toBe(message);
    await change(second.registry.active()!, 'e');
    const third = await restart();
    expect(third.registry.active()!.store.notice()).toBe(message);
  });

  describe('the notice about the missing file', () => {
    const reopen = async () => {
      await storage.write({ ...earlier('one'), file: 'one.boxes' });
      await start();
      const store = registry.active()!.store as DocumentStore<Boxes>;
      expect(store.notice()).toContain('was reopened without its file');
      return store;
    };

    it('goes once the document is saved', async () => {
      const store = await reopen();

      store.markSaved(store.model(), 'one.boxes', { name: 'one.boxes' });
      await settle();

      expect(store.notice()).toBeNull();
    });

    it('goes also when the document was edited while it was saved', async () => {
      const store = await reopen();
      const written = store.model();
      await change(registry.active()!, 'c');
      expect(store.notice()).not.toBeNull();

      store.markSaved(written, 'one.boxes', { name: 'one.boxes' });
      await settle();

      expect(store.dirty()).toBe(true);
      expect(store.notice()).toBeNull();
    });

    it('leaves another notice that was set in the meantime', async () => {
      const store = await reopen();
      store.setNotice('Another notice.');

      store.markSaved(store.model(), 'one.boxes', { name: 'one.boxes' });
      await settle();

      expect(store.notice()).toBe('Another notice.');
    });
  });

  it('says nothing about a file for a document that had none', async () => {
    await storage.write(earlier('one'));
    await start();

    expect(registry.active()!.store.notice()).toBeNull();
  });

  it('writes no draft for a document that was never changed', async () => {
    await start();
    const module = await editor.load();
    const sample = registry.openLoaded(module, {
      model: module.kind.create('Sample'),
      name: 'Sample',
      unsaved: true,
    });
    await settle(DRAFT_PAUSE);
    expect(await stored()).toEqual([]);

    await change(sample, 'c');
    (sample.store as DocumentStore<Boxes>).undo();
    await settle(DRAFT_PAUSE);
    // Changed once, so its draft stays until it is saved or given up.
    expect(await stored()).toHaveLength(1);
  });

  it('leaves the drafts of a window that is open alone, and takes them once it is gone', async () => {
    await start();
    await change(await create(), 'c');

    const other = await restart({ close: false });
    expect(other.names()).toEqual([]);
    expect(other.drafts.failed()).toEqual([]);
    expect(other.drafts.reopened()).toBe(0);
    expect(other.drafts.ready()).toBe(true);
    other.registry.openLoaded(await editor.load(), {
      model: kind.create('Own'),
      name: 'Own',
      unsaved: true,
    });
    other.registry.close(other.registry.active()!.id);
    await settle(DRAFT_PAUSE);
    expect(await stored()).toHaveLength(1);

    host.closeWindow();
    other.host.closeWindow();
    const third = await restart({ close: false });
    expect(third.names()).toEqual(['Untitled']);
  });

  it('lets go of the draft of a closed document', async () => {
    await start();
    const document = await create();
    await change(document, 'c');
    const [draft] = await stored();

    registry.close(document.id);
    await settle();

    await expect(new MemoryHost({ windowOf: host }).drafts!.claim(draft!.id)).resolves.toBe(true);
  });

  it('reports drafts that cannot be read, and opens the others', async () => {
    host.breakDraft('broken');
    await storage.write(earlier('invalid', '{"kind":"boxes"}'));
    await storage.write(earlier('good'));
    await start();

    expect(names()).toEqual(['good.boxes']);
    expect(drafts.reopened()).toBe(1);
    expect(drafts.failed()).toEqual([
      { id: 'broken', error: 'The draft is damaged.' },
      expect.objectContaining({
        name: 'invalid.boxes',
        error: 'boxes must be a list',
        content: '{"kind":"boxes"}',
      }),
    ]);
    expect(await stored()).toHaveLength(3);

    await drafts.download(drafts.failed()[1]!);
    expect(host.exported).toEqual([
      { name: 'invalid.boxes.yaml', mediaType: 'application/yaml', content: '{"kind":"boxes"}' },
    ]);
    expect(await stored()).toHaveLength(3);

    for (const failed of drafts.failed()) await drafts.delete(failed);
    expect(drafts.failed()).toEqual([]);
    expect((await stored()).map((draft) => draft.id)).toEqual(['good']);
  });

  it('reports drafts that cannot be listed', async () => {
    vi.spyOn(storage, 'list').mockRejectedValue(new Error('blocked'));
    await start();

    expect(drafts.messages()).toEqual(['The drafts could not be read: blocked']);
  });

  describe('the viewport', () => {
    const at = (x: number): Viewport => ({ scale: 0.5, position: { x, y: -x } });
    const viewOf = (document: OpenDocument) => document.injector.get(DocumentView);
    /** As a canvas that is left does. */
    const leave = (document: OpenDocument, viewport: Viewport) => {
      viewOf(document).viewport = viewport;
      viewOf(document).left!();
    };
    const storedViewports = () =>
      JSON.parse(device.read(VIEWPORTS_STORAGE_KEY) ?? '{}') as Record<string, unknown>;
    const viewports = () => registry.documents().map((document) => viewOf(document).viewport);

    it('is written when a canvas is left and comes back, also for tabs not shown again', async () => {
      await start();
      const [a, b] = [await create(), await create()];
      await change(a, 'c');
      await change(b, 'c');
      leave(a, at(1));
      leave(b, at(2));

      await restart();
      expect(viewports()).toEqual([at(1), at(2)]);
      expect(registry.documents().every((document) => viewOf(document).earlier)).toBe(true);

      // Neither was shown by a canvas, and the page is left again.
      window.dispatchEvent(new Event('pagehide'));
      await restart();
      expect(viewports()).toEqual([at(1), at(2)]);
    });

    it('is what the canvas shows when the page is left', async () => {
      await start();
      const document = await create();
      await change(document, 'c', 0);
      viewOf(document).live = () => at(3);

      window.dispatchEvent(new Event('pagehide'));
      await settle();
      await restart();

      expect(viewports()).toEqual([at(3)]);
    });

    it.each([
      ['no JSON', '{'],
      ['no object', 'null'],
      ['no numbers', { scale: 1, position: { x: '1', y: 2 } }],
      ['no position', { scale: 1 }],
      ['a scale out of range', { scale: 0, position: { x: 1, y: 2 } }],
      ['nothing', null],
    ])('is not taken from a stored value that is %s', async (_, value) => {
      await storage.write(earlier('one'));
      device.write(
        VIEWPORTS_STORAGE_KEY,
        typeof value === 'string' ? value : JSON.stringify({ 'draft:one': value }),
      );
      await start();

      expect(names()).toEqual(['one.boxes']);
      expect(viewports()).toEqual([null]);
      expect(drafts.messages()).toEqual([]);
    });

    it('is not given to a document that was not restored', async () => {
      await start();
      const first = await create();
      await change(first, 'c');
      leave(first, at(1));

      const second = await create();

      expect(viewOf(second).viewport).toBeNull();
    });

    it('is kept for so many documents only, the one written longest ago dropped', async () => {
      const full = Object.fromEntries(
        Array.from({ length: VIEWPORT_LIMIT }, (_, n) => [`draft:${n}`, at(n)]),
      );
      device.write(VIEWPORTS_STORAGE_KEY, JSON.stringify(full));
      await start();
      const document = await create();
      await change(document, 'c');

      leave(document, at(1));

      const keys = Object.keys(storedViewports());
      expect(keys).toHaveLength(VIEWPORT_LIMIT);
      expect(keys).not.toContain('draft:0');
      expect(keys.at(-1)).toBe(`draft:${document.store.draftId}`);
    });
  });

  it('does nothing with a host without drafts', async () => {
    TestBed.overrideProvider(HOST, { useValue: new MemoryHost({ abilities: ['files'] }) });
    await start();

    await change(await create(), 'c');

    expect(drafts.failed()).toEqual([]);
    expect(drafts.ready()).toBe(true);
    expect(drafts.messages()).toEqual([]);
  });

  describe('the file of a draft', () => {
    const A = 'a.boxes';
    const onDisk = content('a');

    const open = async () => {
      host.writeFile(A, onDisk);
      host.pickNext(A);
      await TestBed.inject(DocumentFiles).open();
      await settle();
      return registry.active()!;
    };
    /** A run with a changed document of the file, and its draft written. */
    const edited = async () => {
      await start();
      const document = await open();
      await change(document, 'new');
      return document;
    };
    /** The next run; `disk` is what the file holds by then, `null` when it is gone. */
    const reopen = async (disk: string | null = onDisk, before?: (next: MemoryHost) => void) => {
      const previous = TestBed.inject(HOST) as MemoryHost;
      previous.closeWindow();
      const next = new MemoryHost({
        windowOf: previous,
        files: disk === null ? {} : { [A]: disk },
      });
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          provideMemoryStorage(device),
          { provide: HOST, useValue: next },
          provideEditorKinds(editor),
        ],
      });
      before?.(next);
      const files = TestBed.inject(DocumentFiles);
      await start();
      const document = registry.active()!;
      return {
        host: next,
        files,
        document,
        store: document.store as DocumentStore<Boxes>,
        change: () => TestBed.inject(FileWatch).changes().get(document.id),
      };
    };
    const boxesOf = (text: string | undefined) => (kind.parse(text!).model as Boxes).boxes;

    it('is stored with the draft, as token and text, in one write', async () => {
      const write = vi.spyOn(storage, 'write');
      await edited();

      expect(write).toHaveBeenCalledTimes(1);
      expect(write.mock.calls[0]![0]).toMatchObject({ token: A, base: onDisk, file: A });
    });

    it('does not hold up the write when the page is left', async () => {
      await start();
      const document = await open();
      const token = host.fileSession!.token.bind(host.fileSession);
      vi.spyOn(host.fileSession!, 'token').mockImplementation(async (ref) => {
        await new Promise((resolve) => setTimeout(resolve, DRAFT_PAUSE / 2));
        return token(ref);
      });
      await change(document, 'new', DRAFT_PAUSE - 1);

      window.dispatchEvent(new Event('pagehide'));
      await settle();

      expect(await stored()).toEqual([expect.objectContaining({ token: A, base: onDisk })]);
    });

    it('leaves the draft written without it when the host cannot give a token', async () => {
      await start();
      const document = await open();
      vi.spyOn(host.fileSession!, 'token').mockRejectedValue(new Error('denied'));

      await change(document, 'new');

      const [draft] = await stored();
      expect(draft).toMatchObject({ file: A });
      expect(draft).not.toHaveProperty('token');
    });

    it('is not stored for a document without a file', async () => {
      await start();
      await change(await create(), 'c');

      const [draft] = await stored();
      expect(draft).not.toHaveProperty('token');
      expect(draft).not.toHaveProperty('base');
    });

    it('is written in place by Save when it is unchanged', async () => {
      await edited();

      const later = await reopen();
      expect(later.store.file()?.name).toBe(A);
      expect(later.store.dirty()).toBe(true);
      expect(later.store.notice()).toBeNull();
      expect(later.change()).toBeUndefined();

      await later.files.save();
      await settle();

      expect(later.host.questions).toEqual([]);
      expect(boxesOf(later.host.readFile(A))).toEqual(['a', 'new']);
      expect(later.store.dirty()).toBe(false);
      expect(await stored()).toEqual([]);
    });

    it('shows the banner when it has changed, and Save asks before overwriting', async () => {
      await edited();
      const theirs = content('theirs');

      const later = await reopen(theirs);
      expect(later.store.file()?.name).toBe(A);
      expect(later.change()).toBe('changed');

      await later.files.save();
      await settle();
      expect(later.host.questions).toHaveLength(1);
      expect(later.host.readFile(A)).toBe(theirs);
      expect(later.store.dirty()).toBe(true);

      later.host.answerNext('overwrite');
      await later.files.save();
      await settle();
      expect(boxesOf(later.host.readFile(A))).toEqual(['a', 'new']);
      expect(later.store.diverged()).toBe(false);
      expect(later.change()).toBeUndefined();
      expect(await stored()).toEqual([]);
    });

    it('still asks after the change was kept and after another restart', async () => {
      await edited();
      const theirs = content('theirs');
      const second = await reopen(theirs);
      TestBed.inject(FileWatch).keep(second.document.id);
      await change(second.document, 'more');
      expect(await stored()).toEqual([expect.objectContaining({ token: A, base: onDisk })]);

      const third = await reopen(theirs);
      expect(third.change()).toBe('changed');
      await third.files.save();

      expect(third.host.questions).toHaveLength(1);
      expect(third.host.readFile(A)).toBe(theirs);
    });

    it('can be reloaded over the draft when it has changed', async () => {
      await edited();
      const later = await reopen(content('theirs'));

      await TestBed.inject(FileWatch).reload(later.document);
      await settle();

      expect(later.store.model().boxes).toEqual(['theirs']);
      expect(later.store.dirty()).toBe(false);
      expect(later.store.diverged()).toBe(false);
      expect(await stored()).toEqual([]);
    });

    it('is the base of the draft after a save that left changes', async () => {
      const document = await edited();
      const store = document.store as DocumentStore<Boxes>;
      const written = store.model();
      await change(document, 'later');

      const text = kind.serialize(written);
      store.markSaved(written, A, store.file(), text);
      await settle(DRAFT_PAUSE);

      expect(await stored()).toEqual([expect.objectContaining({ base: text })]);
    });

    const expectUnbound = async (later: Awaited<ReturnType<typeof reopen>>) => {
      expect(later.store.file()).toBeNull();
      expect(later.store.dirty()).toBe(true);
      expect(later.store.notice()).toContain('was reopened without its file');
      expect(later.change()).toBeUndefined();
      expect(await stored()).toHaveLength(1);
    };

    it('is not bound when it is gone, and the draft keeps token and text', async () => {
      await edited();

      const later = await reopen(null);
      await expectUnbound(later);

      await change(later.document, 'more');
      expect(await stored()).toEqual([expect.objectContaining({ token: A, base: onDisk })]);
    });

    it('is not bound by a token the host does not know', async () => {
      await edited();
      const [draft] = await stored();
      await storage.write({ ...draft!, token: 'unknown' });

      const later = await reopen();
      expect(later.store.model().boxes).toEqual(['a', 'new']);
      await expectUnbound(later);
    });

    it('is not bound by a draft of the old form', async () => {
      await edited();
      const { token: _token, base: _base, ...old } = (await stored())[0]!;
      await storage.write(old);

      const later = await reopen();
      expect(later.store.model().boxes).toEqual(['a', 'new']);
      await expectUnbound(later);
    });

    it('has one tab when it is asked to be opened while the drafts are', async () => {
      await edited();
      let request!: Promise<void>;

      const later = await reopen(onDisk, (next) => {
        next.pickNext(A);
        request = next
          .open({ filters: [] })
          .then((given) => TestBed.inject(DocumentFiles).receive(given![0]!));
      });
      await request;

      expect(registry.documents()).toHaveLength(1);
      expect(later.store.dirty()).toBe(true);
    });

    it('is given to only one of two drafts that have it', async () => {
      await edited();
      const [draft] = await stored();
      await storage.write({ ...draft!, id: 'second', order: draft!.order! + 1 });

      await reopen();

      expect(registry.documents().map(({ store }) => store.file()?.name)).toEqual([A, undefined]);
    });
  });
});
