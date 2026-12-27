import { TestBed } from '@angular/core/testing';
import {
  type FileEntry,
  type FolderEntry,
  type FolderRef,
  HostError,
  HostUnsupportedError,
  type OpenedFile,
} from '@gravionlabs/cartouche-editor';
import { describeHostContract, type HostHarness } from '@gravionlabs/cartouche-editor/testing';
import { BrowserHost } from './browser-host';
import { QuestionDialog } from './question-dialog';

const failure = (name: string) => new DOMException(name, name);

/** A disk with the two ways of a browser to it: the File System Access API, or upload and download. */
function world(fileSystem: boolean) {
  const disk = new Map<string, string>();
  const undo: (() => void)[] = [];
  let picked: string[] = [];
  let cancel = false;
  let writeFailure: string | undefined;
  const takeCancel = () => [cancel, (cancel = false)][0];
  const takeFailure = () => {
    const name = writeFailure;
    writeFailure = undefined;
    if (name) throw failure(name);
  };

  const stub = <T extends object>(target: T, key: string, value: unknown) => {
    const before = Object.getOwnPropertyDescriptor(target, key);
    Object.defineProperty(target, key, { configurable: true, writable: true, value });
    undo.push(() => {
      if (before) Object.defineProperty(target, key, before);
      else delete (target as Record<string, unknown>)[key];
    });
  };

  const fileOf = (name: string) => {
    const content = disk.get(name);
    if (content === undefined) throw failure('NotFoundError');
    return { name, size: content.length, text: async () => content } as unknown as File;
  };
  /** `path` is a name on the disk, or a folder and a name; a new object at each call. */
  const handle = (path: string) => ({
    kind: 'file' as const,
    name: path.slice(path.lastIndexOf('/') + 1),
    path,
    isSameEntry: async (other: { path: string }) => other.path === path,
    getFile: async () => fileOf(path),
    createWritable: async () => {
      let written = '';
      return {
        write: async (data: string) => {
          takeFailure();
          written = data;
        },
        close: async () => void disk.set(path, written),
        abort: async () => {},
      };
    },
  });

  /** The errors of the next calls of a folder, by the call and the path. */
  const folderFailures = new Map<string, string>();
  const failFolder = (call: string, path: string) => {
    const name = folderFailures.get(`${call} ${path}`);
    folderFailures.delete(`${call} ${path}`);
    if (name) throw failure(name);
  };
  /** A folder is there while the disk has a file below it. */
  const directory = (path: string): object => ({
    kind: 'directory' as const,
    name: path.slice(path.lastIndexOf('/') + 1),
    path,
    isSameEntry: async (other: { path: string }) => other.path === path,
    values: async function* () {
      failFolder('list', path);
      const below = [...disk.keys()].filter((file) => file.startsWith(`${path}/`));
      if (below.length === 0) throw failure('NotFoundError');
      const names = new Map<string, boolean>();
      for (const file of below) {
        const [name, ...rest] = file.slice(path.length + 1).split('/');
        names.set(name!, rest.length > 0);
      }
      for (const [name, folder] of names) {
        yield folder ? directory(`${path}/${name}`) : handle(`${path}/${name}`);
      }
    },
    getFileHandle: async (name: string, options?: { create?: boolean }) => {
      const file = `${path}/${name}`;
      failFolder(options?.create ? 'create' : 'look', file);
      if ([...disk.keys()].some((each) => each.startsWith(`${file}/`))) {
        throw failure('TypeMismatchError');
      }
      if (!disk.has(file)) {
        if (!options?.create) throw failure('NotFoundError');
        disk.set(file, '');
      }
      return handle(file);
    },
    removeEntry: async (name: string) => void disk.delete(`${path}/${name}`),
  });
  let pickedFolder: string | undefined;

  const downloads = new Map<string, Blob>();
  if (fileSystem) {
    stub(window, 'showDirectoryPicker', async () => {
      takeFailure();
      if (takeCancel() || pickedFolder === undefined) throw failure('AbortError');
      return directory(pickedFolder);
    });
    stub(window, 'showOpenFilePicker', async () => {
      if (takeCancel()) throw failure('AbortError');
      return picked.map(handle);
    });
    stub(window, 'showSaveFilePicker', async (options: { suggestedName: string }) => {
      if (takeCancel()) throw failure('AbortError');
      return handle(options.suggestedName);
    });
  } else {
    stub(HTMLInputElement.prototype, 'click', function (this: HTMLInputElement) {
      if (takeCancel()) return void this.dispatchEvent(new Event('cancel'));
      const files = (this.multiple ? picked : picked.slice(0, 1)).map((name) =>
        disk.has(name)
          ? fileOf(name)
          : ({
              name,
              text: async () => Promise.reject(failure('NotFoundError')),
            } as unknown as File),
      );
      Object.defineProperty(this, 'files', { value: files });
      this.dispatchEvent(new Event('change'));
    });
    stub(URL, 'createObjectURL', (blob: Blob) => {
      takeFailure();
      const url = `blob:${downloads.size}`;
      downloads.set(url, blob);
      return url;
    });
    stub(URL, 'revokeObjectURL', () => {});
    stub(HTMLAnchorElement.prototype, 'click', function (this: HTMLAnchorElement) {
      downloaded.set(this.download, downloads.get(this.getAttribute('href')!)!);
    });
  }
  const downloaded = new Map<string, Blob>();
  /** The pictures written, each as the browser would read it. */
  const pictures: Blob[] = [];
  let writes = 0;
  stub(
    window,
    'ClipboardItem',
    class {
      constructor(readonly items: Record<string, Promise<Blob>>) {}
    },
  );
  stub(navigator, 'clipboard', {
    writeText: async () => {},
    write: async ([item]: { items: Record<string, Promise<Blob>> }[]) => {
      writes++;
      takeFailure();
      // As a browser: it fails with an error of its own when there is no picture.
      pictures.push(
        await item!.items['image/png']!.catch(() => Promise.reject(failure('DataError'))),
      );
    },
  });

  return {
    disk,
    downloaded,
    pictures,
    writes: () => writes,
    stub,
    handle,
    fileOf,
    pick: (...names: string[]) => (picked = names),
    pickFolder: (path: string) => (pickedFolder = path),
    failFolder: (call: 'list' | 'look' | 'create', path: string, name: string) =>
      void folderFailures.set(`${call} ${path}`, name),
    cancel: () => (cancel = true),
    fail: (name: string) => (writeFailure = name),
    dispose: () => undo.reverse().forEach((restore) => restore()),
  };
}

/** A drag of files, which jsdom cannot make itself. */
function drag(type: 'dragover' | 'drop', items: readonly object[], types = ['Files']): Event {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'dataTransfer', { value: { types, items, dropEffect: 'none' } });
  document.body.dispatchEvent(event);
  return event;
}

function harness(fileSystem: boolean): HostHarness {
  localStorage.clear();
  const fake = world(fileSystem);
  const host = TestBed.runInInjectionContext(() => new BrowserHost());
  return {
    host,
    savesWithoutDialog: !fileSystem,
    // Another program has the focus while it writes; the user then comes back.
    writeFile: (name, content) => {
      fake.disk.set(name, content);
      window.dispatchEvent(new Event('focus'));
    },
    readFile: async (name) => (await fake.downloaded.get(name)?.text()) ?? fake.disk.get(name),
    pickNext: fake.pick,
    pickNextFolder: fake.pickFolder,
    removeFolder: (name) => {
      for (const path of fake.disk.keys()) {
        if (path.startsWith(`${name}/`)) fake.disk.delete(path);
      }
    },
    forgetsFolder: true,
    cancelNextDialog: () => {
      fake.cancel();
      queueMicrotask(() => host.answer(null));
    },
    answerNext: (id) => queueMicrotask(() => host.answer(id)),
    failNextWrite: () => void fake.fail('QuotaExceededError'),
    requestOpen: (name) =>
      void drag('drop', [{ kind: 'file', getAsFile: () => fake.fileOf(name) }]),
    changeDocument: () => {},
    dispose: fake.dispose,
  };
}

describeHostContract(
  'BrowserHost with the File System Access API',
  ['files', 'save-in-place', 'watch', 'folders', 'open-requests', 'drafts', 'clipboard-image'],
  () => harness(true),
);
describeHostContract(
  'BrowserHost with upload and download',
  ['files', 'open-requests', 'drafts', 'clipboard-image'],
  () => harness(false),
);

describe('BrowserHost', () => {
  const filters = [{ description: 'Diagrams', patterns: ['*.uml.yaml'] }];
  let fake: ReturnType<typeof world>;

  beforeEach(() => localStorage.clear());
  afterEach(() => fake.dispose());

  const setUp = (fileSystem = true) => {
    fake = world(fileSystem);
    return TestBed.inject(BrowserHost);
  };
  const open = async (host: BrowserHost) => {
    fake.disk.set('a', 'one');
    fake.pick('a');
    return (await host.open({ filters }))![0]!;
  };

  describe('watch', () => {
    /** The window gets the focus, and every look that starts then ends. */
    const focus = async () => {
      window.dispatchEvent(new Event('focus'));
      await new Promise((done) => setTimeout(done));
    };
    const watched = async () => {
      const host = setUp();
      const { ref } = await open(host);
      const changed = vi.fn<() => void>();
      const stop = host.watch(ref, changed);
      return { host, ref, changed, stop };
    };
    /** A file that was opened through a handle whose `getFile` the test replaces later. */
    const openedThrough = async () => {
      const host = setUp();
      const handle = fake.handle('a');
      fake.stub(window, 'showOpenFilePicker', async () => [handle]);
      const { ref } = await open(host);
      const changed = vi.fn<() => void>();
      const stop = host.watch(ref, changed);
      return { host, handle, ref, changed, stop };
    };

    it('looks at the file only when the window gets the focus, and reports a change once', async () => {
      const { changed, stop } = await watched();

      await focus();
      fake.disk.set('a', 'theirs');
      expect(changed).not.toHaveBeenCalled();
      await focus();
      await focus();

      expect(changed).toHaveBeenCalledOnce();
      stop();
    });

    it('reports a removed file once, and its return', async () => {
      const { host, ref, changed, stop } = await watched();

      fake.disk.delete('a');
      await focus();
      await focus();
      expect(changed).toHaveBeenCalledOnce();
      await expect(host.read(ref)).rejects.toMatchObject({ code: 'not-found' });

      fake.disk.set('a', 'one');
      await focus();
      expect(changed).toHaveBeenCalledTimes(2);
      stop();
    });

    it('does not report its own save, also not to the watch of the old ref', async () => {
      const { host, ref, changed, stop } = await watched();

      await host.save(ref, 'two');
      await focus();
      // The fake dialog picks the suggested name, here that of the open file.
      await host.saveAs('a', 'three');
      await focus();
      expect(changed).not.toHaveBeenCalled();

      fake.disk.set('a', 'two');
      await focus();
      expect(changed).toHaveBeenCalledOnce();
      stop();
    });

    it('does not report a save that is under way while it looks', async () => {
      const { host, handle, ref, changed, stop } = await openedThrough();
      const create = handle.createWritable;
      handle.createWritable = async () => {
        const writable = await create();
        const close = writable.close;
        // Written, but the save is not finished when the window gets the focus.
        writable.close = async () => {
          await close();
          await focus();
        };
        return writable;
      };

      await host.save(ref, 'two');

      expect(changed).not.toHaveBeenCalled();
      stop();
    });

    it('does not report a save that ended while it was looking', async () => {
      const { host, handle, ref, changed, stop } = await openedThrough();
      const get = handle.getFile;
      let answer!: () => void;
      handle.getFile = async () => {
        handle.getFile = get;
        const before = await get();
        await new Promise<void>((done) => (answer = done));
        return before;
      };

      window.dispatchEvent(new Event('focus'));
      await host.save(ref, 'two');
      answer();
      await focus();

      expect(changed).not.toHaveBeenCalled();
      stop();
    });

    it('says nothing while the permission is gone, and looks again later', async () => {
      const { handle, changed, stop } = await openedThrough();
      const get = handle.getFile;
      handle.getFile = async () => Promise.reject(failure('NotAllowedError'));
      fake.disk.set('a', 'theirs');

      await focus();
      expect(changed).not.toHaveBeenCalled();

      handle.getFile = get;
      await focus();
      expect(changed).toHaveBeenCalledOnce();
      stop();
    });

    it('reports nothing after it is stopped, also not for a look under way', async () => {
      const { changed, stop } = await watched();
      fake.disk.set('a', 'theirs');

      window.dispatchEvent(new Event('focus'));
      stop();
      await focus();

      expect(changed).not.toHaveBeenCalled();
    });

    it('does not watch a file without a handle, and says nothing about it', async () => {
      const host = setUp();
      const listen = vi.spyOn(window, 'addEventListener');
      const changed = vi.fn<() => void>();

      const stop = host.watch({ name: 'a' }, changed);
      await focus();

      expect(listen).not.toHaveBeenCalled();
      expect(changed).not.toHaveBeenCalled();
      expect(stop).not.toThrow();
      listen.mockRestore();
    });
  });

  it('writes a picture as image/png, asked for before the picture is there', async () => {
    const host = setUp();
    let done!: (bytes: Uint8Array) => void;

    const copied = host.copy({ image: new Promise((resolve) => (done = resolve)) });

    expect(fake.writes()).toBe(1);
    done(new Uint8Array([137, 80]));
    await copied;
    expect(fake.pictures.map(({ type }) => type)).toEqual(['image/png']);
    expect([...new Uint8Array(await fake.pictures[0]!.arrayBuffer())]).toEqual([137, 80]);
  });

  it('says that it was not allowed to write to the clipboard', async () => {
    const host = setUp();
    fake.fail('NotAllowedError');

    await expect(host.copy({ image: new Uint8Array([1]) })).rejects.toMatchObject({
      code: 'denied',
      message: 'The browser was not allowed to write to the clipboard.',
    });
  });

  it.each([
    ['ClipboardItem', () => fake.stub(window, 'ClipboardItem', undefined)],
    ['clipboard.write', () => fake.stub(navigator, 'clipboard', { writeText: async () => {} })],
  ])('takes no pictures without %s', async (_, remove) => {
    fake = world(true);
    remove();
    const host = TestBed.inject(BrowserHost);

    expect(host.abilities.has('clipboard-image')).toBe(false);
    await expect(host.copy({ image: new Uint8Array([1]) })).rejects.toBeInstanceOf(
      HostUnsupportedError,
    );
  });

  const openAll = async (host: BrowserHost, ...paths: string[]) => {
    for (const path of paths) if (!fake.disk.has(path)) fake.disk.set(path, 'one');
    fake.pick(...paths);
    return (await host.open({ filters, multiple: true }))!.map(({ ref }) => ref);
  };

  it('gives a file that is opened again the same key, and another of its name another', async () => {
    const host = setUp();

    const [first, other] = await openAll(host, 'x/a', 'y/a');
    const [again] = await openAll(host, 'x/a');

    expect([first!.name, other!.name]).toEqual(['a', 'a']);
    expect(first!.key).toBeDefined();
    expect(again!.key).toBe(first!.key);
    expect(other!.key).not.toBe(first!.key);
  });

  it('gives a dropped file the key of the opened one', async () => {
    const host = setUp();
    const [first] = await openAll(host, 'a');
    const opened: OpenedFile[] = [];
    const stop = host.onOpenRequest((file) => opened.push(file));
    const item = {
      kind: 'file',
      getAsFile: () => null,
      getAsFileSystemHandle: async () => fake.handle('a'),
    };

    drag('drop', [item]);
    await vi.waitFor(() => expect(opened).toHaveLength(1));

    expect(opened[0]!.ref.key).toBe(first!.key);
    stop();
  });

  it('gives a new file one key when it is opened twice at once', async () => {
    const host = setUp();

    const [[first], [second]] = await Promise.all([openAll(host, 'a'), openAll(host, 'a')]);

    expect(second!.key).toBe(first!.key);
  });

  it('keeps the key of a file through save and save as', async () => {
    const host = setUp();
    const [first] = await openAll(host, 'a');

    const saved = await host.save(first!, 'two');
    // The fake dialog picks the suggested name, here that of the open file.
    const savedAs = await host.saveAs('a', 'three');
    const created = await host.saveAs('b', 'four');

    expect(saved.key).toBe(first!.key);
    expect(savedAs!.key).toBe(first!.key);
    expect(created!.key).not.toBe(first!.key);
    expect((await openAll(host, 'b'))[0]!.key).toBe(created!.key);
  });

  it('takes a handle that cannot be compared for another file', async () => {
    const host = setUp();
    const broken = { ...fake.handle('a'), isSameEntry: async () => Promise.reject(failure('x')) };
    fake.stub(window, 'showOpenFilePicker', async () => [broken]);
    fake.disk.set('a', 'one');

    const first = (await host.open({ filters }))![0]!;
    const second = (await host.open({ filters }))![0]!;

    expect(second.ref.key).not.toBe(first.ref.key);
    expect(second.content).toBe('one');
  });

  it('gives an uploaded file no key', async () => {
    const host = setUp(false);

    expect((await open(host)).ref.key).toBeUndefined();
  });

  it('neither recreates a removed file nor hides that it is gone', async () => {
    const host = setUp();
    const { ref } = await open(host);
    fake.disk.delete('a');

    await expect(host.save(ref, 'two', { overwrite: true })).rejects.toMatchObject({
      code: 'not-found',
    });
    expect(fake.disk.has('a')).toBe(false);
  });

  it('says that it was not allowed to write', async () => {
    const host = setUp();
    const { ref } = await open(host);
    fake.fail('NotAllowedError');

    await expect(host.save(ref, 'two')).rejects.toMatchObject({ code: 'denied' });
    expect(fake.disk.get('a')).toBe('one');
  });

  it('keeps drafts across a restart and lists a damaged one without losing the others', async () => {
    const draft = { id: '1', name: 'a.uml.yaml', content: 'one', savedAt: '2026-01-01T00:00:00Z' };
    await setUp().drafts.write(draft);
    localStorage.setItem('cartouche-draft:2', '{');
    localStorage.setItem('cartouche-draft:3', 'null');
    localStorage.setItem('cartouche-theme', 'dark');
    TestBed.resetTestingModule();

    const found = await TestBed.inject(BrowserHost).drafts.list();

    expect(found).toHaveLength(3);
    expect(found).toContainEqual(draft);
    expect(found).toContainEqual({ id: '2', error: 'The stored entry is damaged.', content: '{' });
    expect(found).toContainEqual({
      id: '3',
      error: 'The stored entry is damaged.',
      content: 'null',
    });
  });

  it('keeps the order, the time in front and the file name of a draft', async () => {
    const draft = {
      id: '1',
      name: 'a.uml.yaml',
      content: 'one',
      savedAt: '2026-01-01T00:00:00Z',
      order: 3,
      shownAt: 4,
      file: 'a.uml.yaml',
      token: 't1',
      base: 'zero',
    };
    const host = setUp();
    await host.drafts.write(draft);

    await expect(host.drafts.list()).resolves.toEqual([draft]);
  });

  it('says that there is no space for a draft', async () => {
    const host = setUp();
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw failure('QuotaExceededError');
    });

    await expect(
      host.drafts.write({ id: '1', name: 'a', content: 'one', savedAt: '' }),
    ).rejects.toMatchObject({ code: 'no-space' });
    full.mockRestore();
  });

  it('saves no diagram into a JSON file that the user picks', async () => {
    const host = setUp();
    fake.disk.set('a.uml.json', '{}');

    // The fake dialog picks the suggested name.
    await expect(host.saveAs('a.uml.json', 'kind: x')).rejects.toMatchObject({ code: 'other' });
    expect(fake.disk.get('a.uml.json')).toBe('{}');
  });

  it('names a dropped file it cannot read, with the reason', async () => {
    const host = setUp();
    const failed = vi.fn<(error: HostError) => void>();
    const stop = host.onOpenRequest(() => {}, failed);

    drag('drop', [
      {
        kind: 'file',
        getAsFile: () => ({ name: 'gone.uml.yaml' }),
        getAsFileSystemHandle: async () => fake.handle('gone.uml.yaml'),
      },
    ]);

    await vi.waitFor(() => expect(failed).toHaveBeenCalledOnce());
    expect(failed.mock.lastCall?.[0]).toMatchObject({
      code: 'not-found',
      message: '"gone.uml.yaml" could not be opened: The file no longer exists.',
    });
    stop();
  });

  it.each([
    ['shop.uml.yaml', '.uml.yaml'],
    ['shop.architecture.yaml', '.yaml'],
    ['shop.abcdefghij.yaml', '.abcdefghij.yaml'],
    ['shop.abcdefghijk.yaml', '.yaml'],
    ['Order 2.0.svg', '.svg'],
    ['shop.abcdefghijklmnop', undefined],
  ])('saves %s with the ending %s', async (name, ending) => {
    fake = world(true);
    const picker = vi.fn<(options: { types?: unknown }) => Promise<unknown>>(async () =>
      fake.handle(name),
    );
    // The browser rejects a longer ending, so the picker must never get one.
    Object.defineProperty(window, 'showSaveFilePicker', { configurable: true, value: picker });
    const saved = await TestBed.inject(BrowserHost).saveAs(name, 'x');

    expect(saved?.name).toBe(name);
    expect(picker.mock.lastCall?.[0].types).toEqual(
      ending && [{ description: `*${ending}`, accept: { 'application/yaml': [ending] } }],
    );
  });

  it('marks an uploaded file as not writable in place', async () => {
    const host = setUp(false);

    expect((await open(host)).ref.readOnly).toBe(true);
  });

  it('keeps the browser from showing a dragged file, and leaves other drags alone', () => {
    const host = setUp();
    const stop = host.onOpenRequest(() => {});

    expect(drag('dragover', []).defaultPrevented).toBe(true);
    expect(drag('drop', []).defaultPrevented).toBe(true);
    expect(drag('dragover', [], ['text/plain']).defaultPrevented).toBe(false);
    stop();
    expect(drag('dragover', []).defaultPrevented).toBe(false);
  });

  it('gives a dropped file a ref that saves in place', async () => {
    const host = setUp();
    fake.disk.set('a', 'one');
    const opened: OpenedFile[] = [];
    const stop = host.onOpenRequest((file) => opened.push(file));

    drag('drop', [
      {
        kind: 'file',
        getAsFile: () => null,
        getAsFileSystemHandle: async () => fake.handle('a'),
      },
    ]);
    await vi.waitFor(() => expect(opened).toHaveLength(1));
    await host.save(opened[0]!.ref, 'two');

    expect(fake.disk.get('a')).toBe('two');
    stop();
  });

  it('reports a dropped file it cannot read and reads the others', async () => {
    const host = setUp();
    fake.disk.set('a', 'one');
    const opened = vi.fn<(file: OpenedFile) => void>();
    const failed = vi.fn<(error: HostError) => void>();
    const stop = host.onOpenRequest(opened, failed);

    drag('drop', [
      { kind: 'file', getAsFile: () => fake.fileOf('a') },
      {
        kind: 'file',
        getAsFile: () => null,
        getAsFileSystemHandle: async () => ({ kind: 'directory', name: 'folder' }),
      },
    ]);

    await vi.waitFor(() => expect(failed).toHaveBeenCalledOnce());
    expect(failed.mock.lastCall?.[0].message).toBe('"folder" could not be opened: It is a folder.');
    expect(opened).toHaveBeenCalledOnce();
    stop();
  });
});

describe('BrowserHost folders', () => {
  const PATTERNS = ['*.uml.yaml'];
  let fake: ReturnType<typeof world>;
  let host: BrowserHost;

  beforeEach(() => {
    localStorage.clear();
    fake = world(true);
    host = TestBed.inject(BrowserHost);
  });
  afterEach(() => fake.dispose());

  const pick = async (...paths: string[]) => {
    for (const path of paths) fake.disk.set(path, path);
    fake.pickFolder('p');
    return (await host.openFolder())!;
  };
  const list = (folder: FolderRef) => host.listFolder(folder, PATTERNS);
  const names = (folder: FolderEntry) => folder.entries.map(({ name }) => name);

  it('offers no folders without showDirectoryPicker', () => {
    fake.stub(window, 'showDirectoryPicker', undefined);
    TestBed.resetTestingModule();

    expect(TestBed.inject(BrowserHost).abilities.has('folders')).toBe(false);
  });

  it('keeps no folder across a reload', async () => {
    await pick('p/a.uml.yaml');

    await expect(host.lastFolder()).resolves.toBeNull();
  });

  it('says that a folder was not allowed to be opened', async () => {
    fake.fail('SecurityError');

    await expect(host.openFolder()).rejects.toMatchObject({
      name: 'HostError',
      code: 'denied',
      message: 'The browser was not allowed to access the folder.',
    });
  });

  it('marks a folder that cannot be read, and fails when the chosen one cannot', async () => {
    const folder = await pick('p/locked/a.uml.yaml', 'p/b.uml.yaml');
    fake.failFolder('list', 'p/locked', 'NotAllowedError');

    const [locked] = (await list(folder)).root.entries as FolderEntry[];
    expect(locked).toMatchObject({ name: 'locked', unreadable: true, entries: [] });

    fake.failFolder('list', 'p', 'NotAllowedError');
    await expect(list(folder)).rejects.toMatchObject({ code: 'denied' });
  });

  it('leaves out a folder that is removed while the listing runs', async () => {
    const folder = await pick('p/gone/a.uml.yaml', 'p/b.uml.yaml');
    fake.failFolder('list', 'p/gone', 'NotFoundError');

    expect(names((await list(folder)).root)).toEqual(['b.uml.yaml']);
  });

  it('stops 8 levels below the chosen folder, also when a folder of the listing is listed', async () => {
    const at = (levels: number) => `p/${'d/'.repeat(levels)}f${levels}.uml.yaml`;
    const folder = await pick(at(8), at(9));
    const deepest = (root: FolderEntry): FolderEntry =>
      root.entries[0]!.kind === 'folder' ? deepest(root.entries[0]!) : root;

    const { root, cut } = await list(folder);

    expect(cut).toEqual({ depth: 8 });
    expect(names(deepest(root))).toEqual(['f8.uml.yaml']);
    const again = await list(root.entries[0] as FolderEntry);
    expect(again.cut).toEqual({ depth: 8 });
    expect(names(deepest(again.root))).toEqual(['f8.uml.yaml']);
  });

  it('lists at most 5,000 files and folders, the nearest first', async () => {
    const paths = Array.from({ length: 5000 }, (_, n) => `p/sub/${n}.uml.yaml`);
    const folder = await pick(...paths, 'p/a.uml.yaml');

    const { root, cut } = await list(folder);

    expect(cut).toEqual({ entries: 5000 });
    expect(names(root)).toEqual(['sub', 'a.uml.yaml']);
    expect((root.entries[0] as FolderEntry).entries).toHaveLength(4998);
  });

  it('looks at no more than 50,000 entries', async () => {
    const folder = await pick(...Array.from({ length: 50_001 }, (_, n) => `p/${n}.md`));

    expect((await list(folder)).cut).toEqual({ entries: 50_000 });
  });

  it('gives the files of a folder that is picked again the same keys, and the open dialog too', async () => {
    const [first] = (await list(await pick('p/a.uml.yaml'))).root.entries as FileEntry[];
    const [again] = (await list(await pick())).root.entries as FileEntry[];
    expect(again!.key).toBe(first!.key);

    const { ref } = await host.openEntry(first!);
    fake.pick('p/a.uml.yaml');
    const [byDialog] = (await host.open({ filters: [] }))!;
    expect(byDialog!.ref.key).toBe(ref.key);
  });

  it('saves a file of a folder in place, and reports no change for it', async () => {
    const [entry] = (await list(await pick('p/a.uml.yaml'))).root.entries as FileEntry[];
    const { ref } = await host.openEntry(entry!);
    const changed = vi.fn<() => void>();
    const stop = host.watch(ref, changed);

    await host.save(ref, 'saved');
    window.dispatchEvent(new Event('focus'));
    await new Promise((done) => setTimeout(done));

    expect(fake.disk.get('p/a.uml.yaml')).toBe('saved');
    expect(changed).not.toHaveBeenCalled();
    stop();
  });

  it('says that a listed file is gone', async () => {
    const [entry] = (await list(await pick('p/a.uml.yaml'))).root.entries as FileEntry[];
    fake.disk.delete('p/a.uml.yaml');

    await expect(host.openEntry(entry!)).rejects.toMatchObject({ code: 'not-found' });
  });

  const create = (folder: FolderRef, name: string, content = 'new') =>
    host.createFile(folder, name, content, PATTERNS);

  it.each(['.a.uml.yaml', '.uml.yaml', 'a.txt', 'x/a.uml.yaml', 'a\\b.uml.yaml'])(
    'makes no file named %s',
    async (name) => {
      const folder = await pick('p/a.uml.yaml');

      await expect(create(folder, name)).rejects.toMatchObject({ code: 'denied' });
      expect([...fake.disk.keys()]).toEqual(['p/a.uml.yaml']);
    },
  );

  it('makes no JSON file', async () => {
    const folder = await pick('p/a.uml.yaml');

    await expect(host.createFile(folder, 'b.json', '{}', ['*.json'])).rejects.toMatchObject({
      message: 'b.json is a JSON file.',
    });
  });

  it('takes the name of a folder for taken', async () => {
    const folder = await pick('p/a.uml.yaml/b.uml.yaml');

    await expect(create(folder, 'a.uml.yaml')).rejects.toMatchObject({
      message: 'a.uml.yaml exists already.',
    });
  });

  it('writes nothing into a file that appears with content', async () => {
    const folder = await pick('p/a.uml.yaml');
    fake.disk.set('p/b.uml.yaml', 'theirs');
    fake.failFolder('look', 'p/b.uml.yaml', 'NotFoundError');

    await expect(create(folder, 'b.uml.yaml')).rejects.toMatchObject({
      message: 'b.uml.yaml exists already.',
    });
    expect(fake.disk.get('p/b.uml.yaml')).toBe('theirs');
  });

  it('makes one of two new files of a name', async () => {
    const folder = await pick('p/a.uml.yaml');

    const [first, second] = await Promise.allSettled([
      create(folder, 'b.uml.yaml', 'one'),
      create(folder, 'b.uml.yaml', 'two'),
    ]);

    expect([first.status, second.status]).toEqual(['fulfilled', 'rejected']);
    expect(fake.disk.get('p/b.uml.yaml')).toBe('one');
  });

  it('leaves no empty file when writing fails, and the name stays free', async () => {
    const folder = await pick('p/a.uml.yaml');
    fake.fail('QuotaExceededError');

    await expect(create(folder, 'b.uml.yaml')).rejects.toMatchObject({ code: 'no-space' });
    expect(fake.disk.has('p/b.uml.yaml')).toBe(false);
    await create(folder, 'b.uml.yaml');
    expect(fake.disk.get('p/b.uml.yaml')).toBe('new');
  });

  it('says that it was not allowed to write into the folder', async () => {
    const folder = await pick('p/a.uml.yaml');
    fake.failFolder('create', 'p/b.uml.yaml', 'NotAllowedError');

    await expect(create(folder, 'b.uml.yaml')).rejects.toMatchObject({
      code: 'denied',
      message: 'The browser was not allowed to access the folder.',
    });
  });

  it('says that the browser takes a name for no file name', async () => {
    const folder = await pick('p/a.uml.yaml');
    fake.failFolder('look', 'p/b.uml.yaml', 'TypeError');

    await expect(create(folder, 'b.uml.yaml')).rejects.toMatchObject({
      message: '"b.uml.yaml" is no file name.',
    });
  });
});

describe('QuestionDialog', () => {
  const question = (title: string) => ({
    title,
    message: 'Sure?',
    answers: [{ id: 'yes', label: 'Yes' }],
  });

  async function render() {
    const fixture = TestBed.createComponent(QuestionDialog);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    return { fixture, element, dialog: element.querySelector('dialog')! };
  }

  it('shows one question after the other and resolves each with its answer', async () => {
    const host = TestBed.inject(BrowserHost);
    const { fixture, element, dialog } = await render();
    expect(dialog.open).toBe(false);

    const first = host.confirm(question('First'));
    const second = host.confirm(question('Second'));
    await fixture.whenStable();
    expect(dialog.open).toBe(true);
    expect(element.querySelector('h2')?.textContent).toBe('First');

    element.querySelector('button')!.click();
    await expect(first).resolves.toBe('yes');
    await fixture.whenStable();
    expect(element.querySelector('h2')?.textContent).toBe('Second');

    dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
    await expect(second).resolves.toBeNull();
    await fixture.whenStable();
    expect(dialog.open).toBe(false);
  });
});
