import { ApplicationRef, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { clearMocks, mockIPC } from '@tauri-apps/api/mocks';
import {
  AppErrors,
  CanvasControls,
  classDiagramEditor,
  DocumentFiles,
  DocumentRegistry,
  type FileEntry,
  HOST,
  HostError,
  type OpenedFile,
} from '@gravionlabs/cartouche-editor';
import { HX_UPDATE_BACKEND, type HxUpdateBackend, HxUpdateService } from '@gravionlabs/helix-app';
import type { Canvas } from '@gravionlabs/cartouche-editor/canvas';
import { describeHostContract, type HostHarness } from '@gravionlabs/cartouche-editor/testing';
import allowedPatterns from './desktop-file-patterns.json';
import { appConfig } from '../app.config';
import { kinds } from '../kinds';
import { APP_VERSION } from './app-version';
import { BrowserHost } from './browser-host';
import { desktopProviders } from './desktop';
import { QuietStartBackend } from './desktop-updates';
import { provideTauriHost } from './provide-tauri-host';
import {
  type DesktopCommands,
  type DesktopEntry,
  type DesktopFailure,
  type DesktopFile,
  type DesktopSession,
  tauriCommands,
} from './tauri-commands';
import { TauriHost } from './tauri-host';

/** The Rust part with its disk and dialogs, as far as the web part sees it. */
function fakeCommands() {
  const disk = new Map<string, string>();
  const names: string[] = [];
  let picked: string[] = [];
  let cancel = false;
  let writeFailure: DesktopFailure | undefined;
  let waiting: (() => void) | undefined;
  let requested: string[] = [];
  const takeCancel = () => [cancel, (cancel = false)][0];

  const fail = (code: string): never => {
    throw { code, message: code } satisfies DesktopFailure;
  };
  // A number is what the web part knows; here it stands for the path.
  const grant = (name: string) => {
    if (!names.includes(name)) names.push(name);
    return names.indexOf(name);
  };
  const nameOf = (id: number) => names[id] ?? fail('denied');
  const stamp = (content: string) => `${content.length}-${content}`;
  const read = (name: string): DesktopFile => {
    const content = disk.get(name) ?? fail('not-found');
    const location = `~/diagrams/${name}`;
    return { id: grant(name), name, content, stamp: stamp(content), readOnly: false, location };
  };
  const write = (name: string, content: string) => {
    const failure = writeFailure;
    writeFailure = undefined;
    if (failure) throw failure;
    disk.set(name, content);
    return { id: grant(name), name, stamp: stamp(content), location: `~/diagrams/${name}` };
  };

  // Folders: a file `a/b` is `b` in `a`. What the Rust part leaves out is tested there.
  const folders = new Set<string>();
  let pickedFolder: string | undefined;
  let last: string | undefined;
  const chosen = (path: string) => ({ id: grant(path), name: path.split('/').at(-1)! });
  const entries = (path: string): DesktopEntry[] => {
    const below = [...disk.keys()]
      .filter((file) => file.startsWith(`${path}/`))
      .map((file) => file.slice(path.length + 1))
      .filter((file) => !/(^|\/)(\.|node_modules\/|target\/)/.test(file));
    const diagrams = (file: string) => file.toLowerCase().endsWith('.uml.yaml');
    const names = below.filter(diagrams).map((file) => file.split('/'));
    const inner = [...new Set(names.filter((parts) => parts.length > 1).map((parts) => parts[0]!))];
    return [
      ...inner.sort().map((name) => ({
        kind: 'folder' as const,
        ...chosen(`${path}/${name}`),
        entries: entries(`${path}/${name}`),
        unreadable: false,
      })),
      ...names
        .filter((parts) => parts.length === 1)
        .map(([name]) => ({ kind: 'file' as const, ...chosen(`${path}/${name}`), name: name! })),
    ];
  };

  const setUnsaved = vi.fn<DesktopCommands['setUnsaved']>(async () => {});
  const recent: string[] = [];
  const remember = (name: string) => {
    const at = recent.indexOf(name);
    if (at >= 0) recent.splice(at, 1);
    recent.unshift(name);
    recent.splice(10);
  };
  let clicked: ((id: string) => void) | undefined;
  /** The tokens given, and the tabs stored; the token of a file is its name. */
  const tokens = new Set<string>();
  let session: DesktopSession = { files: [], active: null };
  const setMenu = vi.fn<DesktopCommands['setMenu']>(async () => {});
  const setTitle = vi.fn<DesktopCommands['setTitle']>(async () => {});
  const reportShown = vi.fn<DesktopCommands['reportShown']>(async () => {});
  const updatesItself = vi.fn<DesktopCommands['updatesItself']>(async () => false);
  const commands: DesktopCommands = {
    recentFiles: async () => recent.map((id) => ({ id, name: id.split('/').at(-1)! })),
    openRecent: async (id) => {
      if (!recent.includes(id)) fail('denied');
      if (!disk.has(id)) recent.splice(recent.indexOf(id), 1);
      const file = read(id);
      remember(id);
      return file;
    },
    watchMenu: async (listener) => void (clicked = listener),
    sessionToken: async (id) => {
      const name = nameOf(id);
      tokens.add(name);
      return name;
    },
    readSession: async () => session,
    writeSession: async (files, active) => {
      if (files.some(({ token }) => !tokens.has(token))) fail('denied');
      const named = files.map((file) => ({ ...file, name: file.token.split('/').at(-1)! }));
      session = { files: named, active };
    },
    openSessionFile: async (token) => {
      if (!tokens.has(token)) fail('denied');
      return { ...read(token), name: token.split('/').at(-1)! };
    },
    openFolder: async () => {
      const path = pickedFolder;
      pickedFolder = undefined;
      if (takeCancel() || path === undefined) return null;
      folders.add((last = path));
      return chosen(path);
    },
    lastFolder: async () => (last !== undefined && folders.has(last) ? chosen(last) : null),
    listFolder: async (id) => {
      const path = nameOf(id);
      return {
        root: { kind: 'folder', ...chosen(path), entries: entries(path), unreadable: false },
      };
    },
    openEntry: async (id) => {
      const file = read(nameOf(id));
      remember(nameOf(id));
      return { ...file, name: file.name.split('/').at(-1)! };
    },
    createFile: async (id, name, content) => {
      const path = `${nameOf(id)}/${name}`;
      if (disk.has(path)) throw { code: 'other', message: `${name} exists already.` };
      write(path, content);
      remember(path);
      return { ...read(path), name };
    },
    // As the Rust part: the file keeps its number.
    renameFile: async (id, name) => {
      const from = nameOf(id);
      const to = `${from.slice(0, from.lastIndexOf('/') + 1)}${name}`;
      const content = disk.get(from) ?? fail('not-found');
      if (disk.has(to)) throw { code: 'other', message: `${name} exists already.` };
      disk.delete(from);
      disk.set(to, content);
      names[id] = to;
      return { id, name, location: `~/diagrams/${to}` };
    },
    deleteFile: async (id) => {
      const name = nameOf(id);
      if (!disk.delete(name)) fail('not-found');
      const at = recent.indexOf(name);
      if (at >= 0) recent.splice(at, 1);
    },
    // The Rust part holds the rules and their tests; here only the answers of the contract.
    openLinked: async (id, path) => {
      const parts = nameOf(id).split('/').slice(0, -1);
      const reach = [...folders].find((folder) => nameOf(id).startsWith(`${folder}/`));
      const top = reach ?? parts.join('/');
      if (/^$|^[/\\]|^[a-z]+:/i.test(path) || !/\.uml\.yaml$/i.test(path)) fail('denied');
      for (const part of path.split('/')) {
        if (part === '..') parts.pop();
        else if (part !== '.') parts.push(part);
        if (!`${parts.join('/')}/`.startsWith(`${top}/`)) fail('denied');
      }
      const file = read(parts.join('/'));
      remember(file.name);
      return { ...file, name: parts.at(-1)! };
    },
    setMenu,
    openFiles: async (_filters, multiple) => {
      if (takeCancel()) return null;
      const opened = picked.slice(0, multiple ? undefined : 1);
      opened.forEach(remember);
      return opened.map((name) =>
        disk.has(name) ? read(name) : { code: 'not-found', message: `${name} is gone.` },
      );
    },
    readFile: async (id) => read(nameOf(id)),
    saveFile: async (id, content, expected) => {
      const name = nameOf(id);
      const current = disk.get(name) ?? fail('not-found');
      if (expected !== null && stamp(current) !== expected) fail('changed-on-disk');
      return write(name, content);
    },
    saveFileAs: async (suggestedName, content) =>
      takeCancel() ? null : write(suggestedName, content),
    exportFiles: async () => !takeCancel(),
    fileStamp: async (id) => {
      const content = disk.get(nameOf(id));
      return content === undefined ? null : stamp(content);
    },
    watchOpenRequests: async (listener) => {
      waiting = listener;
      if (requested.length > 0) listener();
    },
    takeOpenRequests: async () => {
      const taken = requested;
      requested = [];
      return taken.map((name) =>
        disk.has(name) ? read(name) : { code: 'not-found', message: `${name} is gone.` },
      );
    },
    copyText: async () => {},
    copyImage: async () => {},
    setUnsaved,
    setTitle,
    print: async () => {},
    appVersion: async () => '1.2.3',
    updatesItself,
    reportShown,
  };

  return {
    commands,
    setUnsaved,
    setTitle,
    reportShown,
    updatesItself,
    setMenu,
    click: (id: string) => clicked?.(id),
    disk,
    pickFolder: (path: string) => (pickedFolder = path),
    removeFolder: (path: string) => {
      folders.delete(path);
      for (const file of disk.keys()) if (file.startsWith(`${path}/`)) disk.delete(file);
    },
    pick: (...next: string[]) => (picked = next),
    cancel: () => (cancel = true),
    failNextWrite: (code: string) => (writeFailure = { code, message: code }),
    requestOpen: (name: string) => {
      requested.push(name);
      waiting?.();
    },
  };
}

const PAUSE = 5;

function create() {
  localStorage.clear();
  const fake = fakeCommands();
  const browser = TestBed.runInInjectionContext(() => new BrowserHost());
  return { fake, browser, host: new TauriHost(fake.commands, browser, PAUSE) };
}

function harness(): HostHarness {
  const { fake, browser, host } = create();
  return {
    host,
    writeFile: (name, content) => void fake.disk.set(name, content),
    removeFile: (name) => void fake.disk.delete(name),
    pickNextFolder: fake.pickFolder,
    removeFolder: fake.removeFolder,
    readFile: (name) => fake.disk.get(name),
    pickNext: fake.pick,
    cancelNextDialog: () => {
      fake.cancel();
      queueMicrotask(() => browser.answer(null));
    },
    answerNext: (id) => queueMicrotask(() => browser.answer(id)),
    failNextWrite: (code) => void fake.failNextWrite(code),
    requestOpen: fake.requestOpen,
    changeDocument: () => {},
  };
}

describeHostContract(
  'TauriHost',
  [
    'files',
    'save-in-place',
    'watch',
    'drafts',
    'clipboard-image',
    'open-requests',
    'recent-files',
    'file-session',
    'folders',
    'folder-edit',
    'linked-files',
    'print',
    'native-menu',
  ],
  harness,
);

describe('TauriHost', () => {
  const filters = [{ description: 'Diagrams', patterns: ['*.uml.yaml'] }];
  const later = () => new Promise((done) => setTimeout(done, PAUSE * 8));

  async function open(fake: ReturnType<typeof fakeCommands>, host: TauriHost) {
    fake.disk.set('a', 'one');
    fake.pick('a');
    return (await host.open({ filters }))![0]!;
  }

  it('says where each file is that it reads or saves', async () => {
    const { fake, host } = create();
    const { ref } = await open(fake, host);
    expect(ref.location).toBe('~/diagrams/a');

    await expect(host.save(ref, 'two')).resolves.toMatchObject({ location: '~/diagrams/a' });
    await expect(host.saveAs('b', 'x')).resolves.toMatchObject({ location: '~/diagrams/b' });
    await expect(host.read(ref)).resolves.toMatchObject({ ref: { location: '~/diagrams/a' } });
  });

  it('leaves out the draft of a stored tab that has none', async () => {
    const fake = fakeCommands();
    const host = new TauriHost(
      {
        ...fake.commands,
        readSession: async () => ({
          files: [{ token: 't', name: 'a', draft: null as unknown as undefined }],
          active: null,
        }),
      },
      {} as BrowserHost,
    );
    const { files } = await host.fileSession.read();
    expect(files).toEqual([{ token: 't', name: 'a' }]);
    expect(files[0]).not.toHaveProperty('draft');
  });

  it('copies the bytes of a picture that came later', async () => {
    const { fake, host } = create();
    const copyImage = vi.spyOn(fake.commands, 'copyImage');

    await host.copy({ image: Promise.resolve(new Uint8Array([137, 80])) });

    expect(copyImage).toHaveBeenCalledExactlyOnceWith([137, 80]);
  });

  it('has the page in the window when the Rust part shows the print dialog', async () => {
    const { fake, host } = create();
    let seen: string | null | undefined;
    const print = vi.spyOn(fake.commands, 'print').mockImplementation(async () => {
      seen = document.querySelector('#cx-print-page title')?.textContent;
    });

    await host.print({
      svg: '<svg xmlns="http://www.w3.org/2000/svg"><title>a</title></svg>',
      css: '',
    });

    expect(print).toHaveBeenCalledOnce();
    expect(seen).toBe('a');
    window.dispatchEvent(new Event('afterprint'));
  });

  it('does not report its own saving as a change, but a later change by others', async () => {
    const { fake, host } = create();
    const { ref } = await open(fake, host);
    const changed = vi.fn<() => void>();
    const stop = host.watch(ref, changed);

    await host.save(ref, 'two');
    await later();
    expect(changed).not.toHaveBeenCalled();

    fake.disk.set('a', 'theirs');
    await vi.waitFor(() => expect(changed).toHaveBeenCalledOnce());
    // Back to what was written here is a change as well.
    fake.disk.set('a', 'two');
    await vi.waitFor(() => expect(changed).toHaveBeenCalledTimes(2));
    stop();
  });

  it('reports a removed file once', async () => {
    const { fake, host } = create();
    const { ref } = await open(fake, host);
    const changed = vi.fn<() => void>();
    const stop = host.watch(ref, changed);

    fake.disk.delete('a');
    await later();

    expect(changed).toHaveBeenCalledOnce();
    stop();
  });

  it('passes on files that waited before anyone listened, and why one cannot be read', async () => {
    const { fake, host } = create();
    fake.disk.set('a', 'one');
    fake.requestOpen('a');
    fake.requestOpen('gone');
    const opened = vi.fn<(file: OpenedFile) => void>();
    const failed = vi.fn<(error: HostError) => void>();

    const stop = host.onOpenRequest(opened, failed);

    await vi.waitFor(() => expect(failed).toHaveBeenCalledOnce());
    expect(failed.mock.lastCall?.[0]).toMatchObject({ code: 'not-found' });
    expect(opened).toHaveBeenCalledOnce();
    stop();
  });

  it('keeps the message of a failed command, also one of Tauri itself', async () => {
    const { fake, host } = create();
    fake.commands.saveFileAs = () => Promise.reject('command not allowed');

    await expect(host.saveAs('a', 'x')).rejects.toMatchObject({
      code: 'other',
      message: 'command not allowed',
    });
  });

  it('builds the menu anew only when it differs, and runs what was clicked last', () => {
    const { fake, host } = create();
    const first = vi.fn<() => void>();
    const second = vi.fn<() => void>();
    const command = { id: 'save', label: 'Save', group: 'File', shortcut: 'Mod+S' } as const;

    host.setCommands([{ ...command, run: first }]);
    host.setCommands([{ ...command, run: second }]);
    fake.click('save');
    fake.click('unknown');

    expect(fake.setMenu).toHaveBeenCalledOnce();
    expect(fake.setMenu).toHaveBeenCalledWith([{ ...command, enabled: true }]);
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledOnce();

    host.setCommands([{ ...command, enabled: false, run: second }]);
    expect(fake.setMenu).toHaveBeenCalledTimes(2);
  });

  it('gives names and keys of a listing, the limits that cut it, and opens by number', async () => {
    const { fake, host } = create();
    fake.pickFolder('p');
    const folder = (await host.openFolder())!;
    fake.commands.listFolder = async () => ({
      root: {
        kind: 'folder',
        id: 0,
        name: 'p',
        unreadable: false,
        entries: [
          { kind: 'folder', id: 1, name: 'closed', entries: [], unreadable: true },
          { kind: 'file', id: 2, name: 'a.uml.yaml' },
        ],
      },
      cut: { depth: 8 },
    });
    const openEntry = vi.fn<DesktopCommands['openEntry']>(async () => {
      throw { code: 'denied', message: 'a.uml.yaml is no longer in the folder.' };
    });
    fake.commands.openEntry = openEntry;

    const { root, cut } = await host.listFolder(folder, ['*.uml.yaml']);

    expect(cut).toEqual({ depth: 8 });
    expect(root.entries).toMatchObject([
      { kind: 'folder', key: '1', name: 'closed', unreadable: true },
      { kind: 'file', key: '2', name: 'a.uml.yaml' },
    ]);
    await expect(host.openEntry(root.entries[1] as FileEntry)).rejects.toMatchObject({
      name: 'HostError',
      code: 'denied',
    });
    expect(openEntry).toHaveBeenCalledWith(2);
  });

  it('lets the desktop app list exactly the patterns of its kinds', () => {
    const registered = new Set(kinds.flatMap((kind) => kind.filePatterns));

    expect([...allowedPatterns].sort()).toEqual([...registered].sort());
  });

  it('asks the Rust part for the version once', async () => {
    const { fake, host } = create();
    const appVersion = vi.spyOn(fake.commands, 'appVersion');

    await expect(host.extension(APP_VERSION)).resolves.toBe('1.2.3');
    await expect(host.extension(APP_VERSION)).resolves.toBe('1.2.3');

    expect(appVersion).toHaveBeenCalledOnce();
  });

  it('exports text as UTF-8 bytes', async () => {
    const { fake, host } = create();
    const exported = vi.fn<DesktopCommands['exportFiles']>(async () => true);
    fake.commands.exportFiles = exported;

    await host.exportFiles([{ name: 'a.md', mediaType: 'text/markdown', content: 'é' }]);

    expect(exported).toHaveBeenCalledWith([{ name: 'a.md', content: [0xc3, 0xa9] }]);
  });
});

describe('tauriCommands', () => {
  afterEach(() => clearMocks());

  it('calls the commands of the Rust part with their arguments', async () => {
    const calls: [string, unknown][] = [];
    mockIPC((command, args) => void calls.push([command, args]));
    const commands = tauriCommands();

    await commands.openFiles([], true);
    await commands.readFile(1);
    await commands.saveFile(1, 'x', null);
    await commands.saveFileAs('a', 'x');
    await commands.exportFiles([]);
    await commands.fileStamp(1);
    await commands.takeOpenRequests();
    await commands.copyText('x');
    await commands.copyImage([1]);
    await commands.setUnsaved(true);
    await commands.recentFiles();
    await commands.openRecent('a');
    await commands.sessionToken(1);
    await commands.readSession();
    await commands.writeSession([{ token: 'a', draft: 'd' }], 'a');
    await commands.openSessionFile('a');
    await commands.setMenu([]);
    await commands.openFolder();
    await commands.lastFolder();
    await commands.listFolder(1, ['*.uml.yaml']);
    await commands.openEntry(2);
    await commands.openLinked(2, '../b.uml.yaml', ['*.uml.yaml']);
    await commands.setTitle('a — Cartouche');
    await commands.appVersion();
    await commands.reportShown(3);
    await commands.updatesItself();

    expect(calls).toEqual([
      ['open_files', { filters: [], multiple: true }],
      ['read_file', { id: 1 }],
      ['save_file', { id: 1, content: 'x', expected: null }],
      ['save_file_as', { suggestedName: 'a', content: 'x' }],
      ['export_files', { files: [] }],
      ['file_stamp', { id: 1 }],
      ['take_open_requests', {}],
      ['copy_text', { text: 'x' }],
      ['copy_image', { png: [1] }],
      ['set_unsaved', { unsaved: true }],
      ['recent_files', {}],
      ['open_recent', { id: 'a' }],
      ['session_token', { id: 1 }],
      ['read_session', {}],
      ['write_session', { files: [{ token: 'a', draft: 'd' }], active: 'a' }],
      ['open_session_file', { token: 'a' }],
      ['set_menu', { items: [] }],
      ['open_folder', {}],
      ['last_folder', {}],
      ['list_folder', { id: 1, patterns: ['*.uml.yaml'] }],
      ['open_entry', { id: 2 }],
      ['open_linked', { id: 2, path: '../b.uml.yaml', patterns: ['*.uml.yaml'] }],
      ['set_title', { title: 'a — Cartouche' }],
      ['app_version', {}],
      ['report_shown', { id: 3 }],
      ['updates_itself', {}],
    ]);
  });
});

describe('the desktop app', () => {
  // The first load of the kind takes seconds on a busy machine. It counts here, not in the first test
  // that creates a diagram.
  beforeAll(() => classDiagramEditor.load(), 30_000);

  beforeEach(() => localStorage.clear());

  it('loads its host only inside Tauri', async () => {
    const load = vi.fn<() => Promise<{ provideTauriHost: typeof provideTauriHost }>>(async () => ({
      provideTauriHost,
    }));

    await expect(desktopProviders({}, load)).resolves.toEqual([]);
    expect(load).not.toHaveBeenCalled();
    await expect(
      desktopProviders({ __TAURI_INTERNALS__: {} }, async () => ({
        provideTauriHost: () => provideTauriHost(fakeCommands().commands),
      })),
    ).resolves.toHaveLength(1);
  });

  it('takes the place of the browser and says whether closing has to ask', async () => {
    const { commands, setUnsaved } = fakeCommands();
    TestBed.configureTestingModule({
      providers: [...appConfig.providers, provideTauriHost(commands)],
    });
    const settle = () => TestBed.inject(ApplicationRef).whenStable();
    expect(TestBed.inject(HOST)).toBeInstanceOf(TauriHost);

    const document = await TestBed.inject(DocumentRegistry).create(classDiagramEditor);
    await settle();
    expect(setUnsaved).toHaveBeenLastCalledWith(false);

    document.store.apply((model) => ({ ...(model as object) }));
    await settle();
    expect(setUnsaved).toHaveBeenLastCalledWith(true);
  });

  it('takes no command of the native menu while it installs an update', async () => {
    const { commands, updatesItself, setMenu, click } = fakeCommands();
    updatesItself.mockResolvedValue(true);
    const updater: HxUpdateBackend = {
      check: async () => ({ version: '9.0.0', notes: null, date: null }),
      install: () => new Promise(() => {}),
      relaunch: async () => {},
    };
    TestBed.configureTestingModule({
      providers: [
        ...appConfig.providers,
        provideTauriHost(commands),
        { provide: HX_UPDATE_BACKEND, useValue: new QuietStartBackend(updater) },
      ],
    });
    const run = vi.fn<() => void>();
    const host = TestBed.inject(HOST);
    host.setCommands?.([{ id: 'x', label: 'X', group: 'File', enabled: true, run }]);
    const service = TestBed.inject(HxUpdateService);
    await vi.waitFor(() => expect(service.state().status).toBe('available'));
    expect(setMenu).toHaveBeenCalled();

    click('x');
    void service.installAndRestart();
    await vi.waitFor(() => expect(service.state().status).toBe('installing'));
    click('x');

    expect(run).toHaveBeenCalledTimes(1);
    document.body.inert = false;
  });

  it('names the document shown in the title of the window', async () => {
    const { commands, setTitle } = fakeCommands();
    TestBed.configureTestingModule({
      providers: [...appConfig.providers, provideTauriHost(commands)],
    });
    const settle = () => TestBed.inject(ApplicationRef).whenStable();
    const registry = TestBed.inject(DocumentRegistry);
    await settle();
    expect(setTitle).toHaveBeenLastCalledWith('Cartouche');

    const document = await registry.create(classDiagramEditor);
    await settle();
    expect(setTitle).toHaveBeenLastCalledWith('Untitled — Cartouche');

    document.store.apply((model) => ({ ...(model as object) }));
    await settle();
    expect(setTitle).toHaveBeenLastCalledWith('• Untitled — Cartouche');

    registry.close(document.id);
    await settle();
    expect(setTitle).toHaveBeenLastCalledWith('Cartouche');
  });

  /** The desktop app with a document of a file, and a canvas that has not drawn yet. */
  async function showing(key: string | null = '3', elements = 1) {
    const fake = fakeCommands();
    TestBed.configureTestingModule({
      providers: [...appConfig.providers, provideTauriHost(fake.commands)],
    });
    const settle = () => TestBed.inject(ApplicationRef).whenStable();
    const module = await classDiagramEditor.load();
    const document = TestBed.inject(DocumentRegistry).openLoaded(module, {
      model: module.kind.create('a'),
      name: 'a.uml.yaml',
      file: key === null ? undefined : { name: 'a.uml.yaml', key },
    });
    const shown = signal(false);
    const places = new Map(
      Array.from({ length: elements }, (_, n) => [`${n}`, { x: 0, y: 0, width: 1, height: 1 }]),
    );
    const canvas = { shown: () => shown(), places: () => places } as unknown as Canvas;
    const controls = document.injector.get(CanvasControls);
    const draw = async () => {
      controls.register(canvas);
      shown.set(true);
      await settle();
    };
    await settle();
    return { ...fake, document, controls, canvas, shown, draw, settle };
  }

  it('reports a file once, when the canvas has drawn its elements', async () => {
    const { reportShown, controls, canvas, shown, settle } = await showing();
    expect(reportShown).not.toHaveBeenCalled();

    controls.register(canvas);
    await settle();
    expect(reportShown).not.toHaveBeenCalled();

    shown.set(true);
    await settle();
    expect(reportShown).toHaveBeenCalledExactlyOnceWith(3);

    controls.unregister(canvas);
    await settle();
    controls.register(canvas);
    await settle();
    expect(reportShown).toHaveBeenCalledTimes(1);
  });

  it('does not report a diagram without elements', async () => {
    const { reportShown, draw } = await showing('3', 0);

    await draw();

    expect(reportShown).not.toHaveBeenCalled();
  });

  it('does not report a document without a file', async () => {
    const { reportShown, draw } = await showing(null);

    await draw();

    expect(reportShown).not.toHaveBeenCalled();
  });

  it('does not report after an unexpected error', async () => {
    const { reportShown, draw } = await showing();
    TestBed.inject(AppErrors).report(new Error('broken'));

    await draw();

    expect(reportShown).not.toHaveBeenCalled();
  });

  it('does not report after a file could not be opened', async () => {
    const { reportShown, draw } = await showing();
    TestBed.inject(DocumentFiles).report('"b.uml.yaml" could not be opened.');

    await draw();

    expect(reportShown).not.toHaveBeenCalled();
  });
});
