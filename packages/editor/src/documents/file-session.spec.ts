import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { HOST_ABILITIES, type OpenedFile } from '../host/host';
import { HOST } from '../host/host-token';
import { MemoryHost } from '../host/memory-host';
import { DocumentFiles } from '../shell/document-files';
import { DocumentRegistry } from './document-registry';
import type { DocumentStore } from './document-store';
import { DRAFT_PAUSE, DraftStore } from './draft-store';
import { provideEditorKinds } from './editor-kind';
import { FileSessionStore } from './file-session';
import { addBox, boxEditor, boxKind, type Boxes } from './testing-kind';
import { DocumentView, type Viewport } from './view-state';
import { MemoryStorage, provideMemoryStorage } from '../testing/memory-storage';

// The box format has no field `kind`, so the test kind reads its files as YAML of this form.
const kind = {
  ...boxKind,
  filePatterns: ['*.boxes'],
  parse: (text: string) => {
    const { title, boxes } = JSON.parse(text) as Boxes;
    if (!Array.isArray(boxes)) throw new Error('boxes must be a list');
    return { model: { title, boxes }, notes: [] };
  },
  serialize: ({ title, boxes }: Boxes) => JSON.stringify({ kind: 'boxes', title, boxes }),
};
const content = (...boxes: string[]) => kind.serialize({ title: 't', boxes });
const [A, B, C] = ['a.boxes', 'b.boxes', 'c.boxes'] as const;

describe('FileSessionStore with MemoryHost', () => {
  const editor = { ...boxEditor, load: async () => ({ ...(await boxEditor.load()), kind }) };

  let host: MemoryHost;
  let registry: DocumentRegistry;
  let files: DocumentFiles;
  let session: FileSessionStore;

  let device: MemoryStorage;

  beforeEach(() => {
    device = new MemoryStorage();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const settle = async () => {
    TestBed.tick();
    await new Promise((resolve) => setTimeout(resolve));
    await TestBed.inject(ApplicationRef).whenStable();
  };
  /** Sets up the program on a host, without its file session yet. */
  const program = (next: MemoryHost) => {
    host = next;
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideMemoryStorage(device),
        { provide: HOST, useValue: next },
        provideEditorKinds(editor),
      ],
    });
    registry = TestBed.inject(DocumentRegistry);
    files = TestBed.inject(DocumentFiles);
  };
  const start = async () => {
    session = TestBed.inject(FileSessionStore);
    const failure = await session.restored;
    await settle();
    return failure;
  };
  const first = () =>
    program(new MemoryHost({ files: { [A]: content('a'), [B]: content('b'), [C]: content('c') } }));
  /** The next run of the program on the same storage and files. */
  const next = () => {
    host.closeWindow();
    program(new MemoryHost({ windowOf: host, files: filesOf(host) }));
  };
  const filesOf = (of: MemoryHost) =>
    Object.fromEntries(
      [A, B, C].flatMap((name) => {
        const text = of.readFile(name);
        return text === undefined ? [] : [[name, text]];
      }),
    );
  const restart = async () => {
    next();
    return start();
  };
  const open = async (...names: string[]) => {
    host.pickNext(...names);
    await files.open();
    await settle();
  };
  const tabs = () => registry.documents().map(({ store }) => store.name());
  const front = () => registry.active()?.store.name();
  const idOf = (name: string) => registry.documents().find((d) => d.store.name() === name)!.id;
  const stored = () => host.fileSession!.read();

  it('opens the files of the last run in their order, with the same one in front', async () => {
    first();
    await start();
    await open(C, A, B);
    registry.activate(idOf(A));
    await settle();

    await expect(restart()).resolves.toBeNull();

    expect(tabs()).toEqual([C, A, B]);
    expect(front()).toBe(A);
    expect(registry.anyDirty()).toBe(false);
  });

  const viewOf = (name: string) =>
    registry
      .documents()
      .find((document) => document.store.name() === name)!
      .injector.get(DocumentView);
  const at = (x: number): Viewport => ({ scale: 0.5, position: { x, y: -x } });
  /** As a canvas that is left does. */
  const leave = (name: string, viewport: Viewport) => {
    viewOf(name).viewport = viewport;
    viewOf(name).left!();
  };

  it('gives each restored tab its viewport, also one not shown again', async () => {
    first();
    await start();
    await open(A, B);
    leave(A, at(1));
    leave(B, at(2));

    await restart();
    expect([viewOf(A).viewport, viewOf(B).viewport]).toEqual([at(1), at(2)]);

    window.dispatchEvent(new Event('pagehide'));
    await restart();
    expect([viewOf(A).viewport, viewOf(B).viewport]).toEqual([at(1), at(2)]);
  });

  it('gives a file that is opened anew no viewport of an earlier run', async () => {
    first();
    await start();
    await open(A);
    leave(A, at(1));
    registry.close(registry.active()!.id);
    await settle();

    await restart();
    await open(A);

    expect(viewOf(A).viewport).toBeNull();
  });

  it('stores each change of the tabs, their order and the one in front', async () => {
    first();
    await start();
    await open(A, B);
    await expect(stored()).resolves.toMatchObject({
      files: [{ token: A }, { token: B }],
      active: B,
    });

    registry.activate(idOf(A));
    await settle();
    await expect(stored()).resolves.toMatchObject({ active: A });

    registry.arrange([idOf(B), idOf(A)]);
    await settle();
    await expect(stored()).resolves.toMatchObject({ files: [{ token: B }, { token: A }] });

    registry.close(idOf(A));
    await settle();
    await expect(stored()).resolves.toMatchObject({ files: [{ token: B }], active: B });
    await restart();
    expect(tabs()).toEqual([B]);

    registry.close(idOf(B));
    await settle();
    await restart();
    expect(tabs()).toEqual([]);
  });

  it('stores a tab anew when its file has another name, also under the same key', async () => {
    program(new MemoryHost({ files: { [A]: content('a') } }));
    await start();
    await open(A);
    await settle();
    const { store } = registry.documents()[0]!;
    const write = vi.spyOn(host.fileSession!, 'write');

    // As the desktop app renames: the key is the same, the token of the name another.
    store.rename({ name: B, key: store.file()!.key });
    await settle();

    expect(write).toHaveBeenCalledWith([{ token: B }], B);
  });

  it('leaves out files that cannot be opened, names them in one message and opens the others', async () => {
    first();
    await start();
    await open(A, B, C);
    host.removeFile(A);
    host.writeFile(C, 'no diagram');

    const failure = await restart();

    expect(tabs()).toEqual([B]);
    expect(failure).toContain(`"${A}"`);
    expect(failure).toContain(`"${C}"`);
    await expect(stored()).resolves.toMatchObject({ files: [{ token: B }] });
  });

  it('brings a file given at the start to the front and opens it once', async () => {
    first();
    await start();
    await open(A, B, C);
    registry.activate(idOf(C));
    await settle();

    next();
    const given = await host.read((await host.fileSession!.open(B)).ref);
    const restoring = start();
    await files.receive(given);
    await restoring;
    await settle();

    expect(tabs()).toEqual([A, B, C]);
    expect(front()).toBe(B);
  });

  it('keeps a file in front that the session does not have', async () => {
    first();
    await start();
    await open(A);

    next();
    host.pickNext(B);
    const [given] = (await host.open({ filters: [] })) as readonly OpenedFile[];
    await files.receive(given!);
    await start();

    expect(tabs().sort()).toEqual([A, B]);
    expect(front()).toBe(B);
  });

  it('opens no file a draft holds, and shows the draft where it was in front', async () => {
    first();
    await start();
    await open(A, B);
    registry.activate(idOf(A));
    (registry.active()!.store as DocumentStore<Boxes>).apply(addBox('new'));
    vi.useFakeTimers();
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(DRAFT_PAUSE);
    vi.useRealTimers();
    await settle();

    await restart();

    expect(TestBed.inject(DraftStore).reopened()).toBe(1);
    expect(tabs()).toEqual([A, B]);
    expect(front()).toBe(A);
    expect(registry.active()!.store.file()?.name).toBe(A);
    expect(registry.active()!.store.dirty()).toBe(true);
  });

  it('brings the file to the front that was there, also with a draft of another', async () => {
    first();
    await start();
    await open(A, B);
    vi.useFakeTimers();
    (registry.active()!.store as DocumentStore<Boxes>).apply(addBox('new'));
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(DRAFT_PAUSE);
    vi.useRealTimers();
    registry.activate(idOf(A));
    await settle();

    await restart();

    expect(tabs()).toEqual([A, B]);
    expect(front()).toBe(A);
  });

  it('opens the file when its draft was never written', async () => {
    first();
    await start();
    await open(A);
    (registry.active()!.store as DocumentStore<Boxes>).apply(addBox('new'));
    await settle();

    await restart();

    expect(tabs()).toEqual([A]);
    expect(registry.active()!.store.file()?.name).toBe(A);
  });

  it('stores nothing until the earlier files are open', async () => {
    first();
    await start();
    await open(A, B);

    next();
    const write = vi.spyOn(host.fileSession!, 'write');
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    const read = host.fileSession!.open.bind(host.fileSession);
    vi.spyOn(host.fileSession!, 'open').mockImplementation(async (token) => {
      if (token === B) await held;
      return read(token);
    });
    const restoring = start();
    // The app is usable meanwhile.
    await vi.waitFor(() => expect(tabs()).toEqual([A]));
    await open(C);
    expect(write).not.toHaveBeenCalled();
    release();
    await restoring;
    await settle();

    // What the user opened meanwhile keeps its place.
    expect(tabs()).toEqual([A, C, B]);
    expect(front()).toBe(C);
    await expect(stored()).resolves.toMatchObject({
      files: [{ token: A }, { token: C }, { token: B }],
      active: C,
    });
  });

  it('does nothing with a host that cannot open files again, such as a browser', async () => {
    const abilities = HOST_ABILITIES.filter(
      (ability) => ability !== 'file-session' && ability !== 'document-session',
    );
    program(new MemoryHost({ abilities, files: { [A]: content('a') } }));
    await start();
    await open(A);

    program(new MemoryHost({ abilities, windowOf: host }));
    await expect(start()).resolves.toBeNull();

    expect(host.fileSession).toBeUndefined();
    expect(tabs()).toEqual([]);
  });
});
