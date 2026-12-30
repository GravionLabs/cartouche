import { YamlProblems } from './yaml-problems';

/** What `YamlProblems` asks of VS Code while it checks the documents that are open. */
const vscode = vi.hoisted(() => {
  const listener = () => ({ dispose: () => {} });
  type Listener = (event: never) => void;
  const events: Record<string, Listener> = {};
  const on = (name: string) => (listen: Listener) => {
    events[name] = listen;
    return listener();
  };
  const documents: unknown[] = [];
  const problems = new Map<string, unknown[]>();
  const workspace = { holds: true, changed: () => {} };
  const uri = (scheme: string, path: string) => ({
    scheme,
    path,
    toString: () => `${scheme}://${path}`,
  });
  /** The disk by path; a text is a file, a `code` is what reading it fails with. */
  type Entry = string | { type?: number; size?: number; code?: string; text?: string };
  const files = new Map<string, Entry>();
  const entry = (path: string) => {
    const found = files.get(path);
    if (found === undefined) throw Object.assign(new Error(), { code: 'FileNotFound' });
    return found;
  };
  const watchers: { folder: string; events: Record<string, Listener>; disposed: boolean }[] = [];
  return {
    documents,
    problems,
    workspace,
    events,
    files,
    watchers,
    uri,
    api: {
      DiagnosticSeverity: { Error: 0, Warning: 1, Information: 2 },
      FileType: { Unknown: 0, File: 1, Directory: 2, SymbolicLink: 64 },
      Diagnostic: class {
        constructor(
          readonly range: unknown,
          readonly message: string,
          readonly severity: number,
        ) {}
      },
      Range: class {
        constructor(
          readonly line: number,
          readonly character: number,
          readonly endLine: number,
          readonly endCharacter: number,
        ) {}
      },
      RelativePattern: class {
        constructor(
          readonly base: { path: string },
          readonly pattern: string,
        ) {}
      },
      Uri: {
        joinPath: (from: { scheme: string; path: string }, ...names: string[]) => {
          const parts: string[] = [];
          for (const part of [from.path, ...names].join('/').split('/')) {
            if (part === '..') parts.pop();
            else if (part !== '' && part !== '.') parts.push(part);
          }
          return uri(from.scheme, `/${parts.join('/')}`);
        },
      },
      Disposable: {
        from: (...parts: { dispose(): void }[]) => ({
          dispose: () => parts.forEach((part) => part.dispose()),
        }),
      },
      languages: {
        createDiagnosticCollection: () => ({
          set: (uri: { path: string }, found: unknown[]) => problems.set(uri.path, found),
          delete: (uri: { path: string }) => problems.delete(uri.path),
          forEach: (each: (uri: { toString(): string }) => void) =>
            [...problems.keys()].forEach((path) => each(uri('file', path))),
          dispose: () => {},
        }),
      },
      window: { tabGroups: { onDidChangeTabs: listener } },
      workspace: {
        textDocuments: documents,
        fs: {
          stat: async (uri: { path: string }) => {
            const found = entry(uri.path);
            if (typeof found === 'string') return { type: 1, size: found.length };
            if (found.type === undefined)
              throw Object.assign(new Error(), { code: (found as { code?: string }).code });
            return { type: found.type, size: found.size ?? 0 };
          },
          readFile: async (uri: { path: string }) => {
            const found = entry(uri.path);
            const text = typeof found === 'string' ? found : found.text;
            if (text !== undefined) return new TextEncoder().encode(text);
            throw Object.assign(new Error(), { code: (found as { code?: string }).code });
          },
        },
        getWorkspaceFolder: (of: { path: string }) =>
          workspace.holds && of.path.startsWith('/w/') ? {} : undefined,
        createFileSystemWatcher: (pattern: string | { base: { path: string } }) => {
          const watcher = {
            folder: typeof pattern === 'string' ? pattern : pattern.base.path,
            events: {} as Record<string, Listener>,
            disposed: false,
          };
          watchers.push(watcher);
          const on = (name: string) => (listen: Listener) => {
            watcher.events[name] = listen;
            return listener();
          };
          return {
            onDidDelete: on('delete'),
            onDidCreate: on('create'),
            onDidChange: on('change'),
            dispose: () => (watcher.disposed = true),
          };
        },
        onDidChangeWorkspaceFolders: (changed: () => void) => {
          workspace.changed = changed;
          return listener();
        },
        onDidDeleteFiles: on('deleteFiles'),
        onDidRenameFiles: on('renameFiles'),
        onDidOpenTextDocument: listener,
        onDidChangeTextDocument: on('changeText'),
        onDidCloseTextDocument: on('close'),
      },
    },
  };
});
vi.mock('vscode', () => vscode.api);

/** The problems of a file with that name and content, or `undefined` when it is not checked. */
function problemsOf(path: string, content: unknown, scheme = 'file'): unknown[] | undefined {
  const text = `${JSON.stringify(content, null, 2)}\n`;
  vscode.problems.clear();
  vscode.documents.splice(0, Infinity, {
    uri: { scheme, path, toString: () => `${scheme}://${path}` },
    isClosed: false,
    getText: () => text,
  });
  new YamlProblems();
  return vscode.problems.get(path);
}

const classes = {
  kind: 'class-diagram',
  version: 1,
  name: 'Shop',
  classes: [{ id: 'order', name: 'Order' }],
  relations: [{ id: 'places', kind: 'association', from: 'order', to: 'customer' }],
};

const entities = {
  kind: 'er-diagram',
  version: 1,
  name: 'Shop',
  entities: [{ id: 'a', name: 'Order', attributes: [{ name: 'id', key: true }] }],
  relationships: [{ id: 'r', from: 'a', to: 'nobody', cardinality: { from: 'one', to: 'many' } }],
};

describe('YamlProblems', () => {
  beforeEach(() => {
    vscode.workspace.holds = true;
  });

  it('lists a finding of a *.uml.json file at the value', () => {
    expect(problemsOf('/w/shop.uml.json', classes)).toMatchObject([
      {
        code: 'unknown-class',
        source: 'Cartouche',
        severity: 0,
        // The line `      "to": "customer"`, from the quote of the value to its end.
        range: { line: 15, character: 12, endLine: 15, endCharacter: 22 },
      },
    ]);
  });

  it('lists a finding of an *.er.json file at the value', () => {
    const line = JSON.stringify(entities, null, 2).split('\n').indexOf('      "to": "nobody",');

    expect(problemsOf('/w/shop.er.json', entities)).toMatchObject([
      { severity: 0, range: { line, character: 12, endLine: line, endCharacter: 20 } },
    ]);
  });

  it('leaves a JSON file alone that is no diagram by its name', () => {
    expect(problemsOf('/w/package.json', classes)).toBeUndefined();
  });

  it('lists the findings of a file of a virtual workspace until its folder leaves it', () => {
    expect(problemsOf('/w/shop.uml.json', classes, 'vscode-vfs')).toHaveLength(1);

    vscode.workspace.holds = false;
    vscode.workspace.changed();

    expect(vscode.problems.has('/w/shop.uml.json')).toBe(false);
  });

  it('leaves the old version of a file alone, which is not in the workspace', () => {
    vscode.workspace.holds = false;

    expect(problemsOf('/w/shop.uml.json', classes, 'git')).toBeUndefined();
  });
});

const sequence = (file: string) => `kind: sequence-diagram
version: 1
name: Sign in
participants:
  - id: user
    name: User
    kind: actor
messages:
  - id: login
    ref: Log in
    file: ${file}
    over:
      - user
`;

const OTHER = `kind: sequence-diagram
version: 1
name: Other
participants: []
messages: []
`;

describe('YamlProblems, the file of a reference', () => {
  let problems: YamlProblems;

  beforeEach(() => {
    vi.useFakeTimers();
    vscode.workspace.holds = true;
    vscode.problems.clear();
    vscode.files.clear();
    vscode.watchers.length = 0;
    vscode.documents.length = 0;
  });

  afterEach(() => {
    problems.dispose();
    vi.useRealTimers();
  });

  function open(text: string, path = '/w/a/sign-in.uml.yaml', scheme = 'file') {
    const document = {
      uri: vscode.uri(scheme, path),
      isClosed: false,
      text,
      getText: () => document.text,
    };
    vscode.documents.push(document);
    return document;
  }

  /** Lets the pause pass and the look-ups end. */
  const settle = () => vi.advanceTimersByTimeAsync(1000);

  const codes = (path = '/w/a/sign-in.uml.yaml') =>
    (vscode.problems.get(path) as { code: string }[] | undefined)?.map(({ code }) => code);

  async function codesWith(file: string, path?: string, scheme?: string) {
    open(sequence(file), path, scheme);
    problems = new YamlProblems();
    await settle();
    return codes(path);
  }

  it('warns at the line of the reference that the file does not exist', async () => {
    await codesWith('../other.uml.yaml');

    expect(vscode.problems.get('/w/a/sign-in.uml.yaml')).toMatchObject([
      {
        code: 'file-not-found',
        severity: 1,
        message: 'The file "../other.uml.yaml" of the reference "login" does not exist',
        range: { line: 8, character: 4 },
      },
    ]);
  });

  it('warns that the file is a diagram of another kind, or none', async () => {
    vscode.files.set('/w/other.uml.yaml', 'kind: class-diagram\nversion: 1\nname: A\n');
    expect(await codesWith('../other.uml.yaml')).toEqual(['file-not-a-sequence-diagram']);
    problems.dispose();

    vscode.documents.length = 0;
    vscode.files.set('/w/a/folder', { type: 2 });
    expect(await codesWith('folder')).toEqual(['file-not-a-sequence-diagram']);
  });

  it.each([
    ['a sequence diagram', OTHER],
    ['a link to one', { type: 65, text: OTHER }],
    ['not allowed to be read', { code: 'NoPermissions' }],
    ['larger than a diagram', { type: 1, size: 6 * 1024 * 1024 }],
  ])('says nothing of a file that is %s', async (_, file) => {
    vscode.files.set('/w/a/other.uml.yaml', file);

    expect(await codesWith('other.uml.yaml')).toEqual([]);
  });

  it('takes a link that leads nowhere for a missing file', async () => {
    vscode.files.set('/w/a/other.uml.yaml', { type: 64 });

    expect(await codesWith('other.uml.yaml')).toEqual(['file-not-found']);
  });

  it('says nothing about a diagram that was never saved', async () => {
    expect(await codesWith('other.uml.yaml', '/Untitled-1.uml.yaml', 'untitled')).toEqual([]);
  });

  it.each(['create', 'change', 'delete'])('follows the %s of a named file', async (event) => {
    if (event !== 'create') vscode.files.set('/w/a/other.uml.yaml', OTHER);
    expect(await codesWith('other.uml.yaml')).toEqual(event === 'create' ? ['file-not-found'] : []);

    if (event === 'create') vscode.files.set('/w/a/other.uml.yaml', OTHER);
    else if (event === 'change') vscode.files.set('/w/a/other.uml.yaml', 'no diagram');
    else vscode.files.delete('/w/a/other.uml.yaml');
    vscode.watchers[0]!.events[event]!(vscode.uri('file', '/w/a/other.uml.yaml') as never);
    await settle();

    expect(codes()).toEqual(
      { create: [], change: ['file-not-a-sequence-diagram'], delete: ['file-not-found'] }[event],
    );
  });

  it('follows the renaming of a folder above a named file', async () => {
    vscode.files.set('/w/b/other.uml.yaml', OTHER);
    expect(await codesWith('../b/other.uml.yaml')).toEqual([]);

    vscode.files.clear();
    vscode.events['renameFiles']!({
      files: [{ oldUri: vscode.uri('file', '/w/b'), newUri: vscode.uri('file', '/w/c') }],
    } as never);
    await settle();

    expect(codes()).toEqual(['file-not-found']);
  });

  it('watches a named file outside the workspace until the document is closed', async () => {
    const document = open(sequence('../../x/other.uml.yaml'));
    problems = new YamlProblems();
    await settle();
    const [watcher] = vscode.watchers.filter(({ folder }) => folder === '/x');

    vscode.files.set('/x/other.uml.yaml', OTHER);
    watcher!.events['create']!(vscode.uri('file', '/x/other.uml.yaml') as never);
    await settle();
    expect(codes()).toEqual([]);

    vscode.events['close']!(document as never);
    expect(watcher!.disposed).toBe(true);
  });

  /** A look-up that ends when the test says so. */
  function held() {
    const ends: ((found: { found: boolean }) => void)[] = [];
    problems = new YamlProblems(() => new Promise((end) => ends.push(end)));
    return ends;
  }

  it('keeps the findings of the newest text when an older check ends later', async () => {
    const document = open(sequence('old.uml.yaml'));
    const ends = held();
    document.text = sequence('new.uml.yaml');
    vscode.events['changeText']!({ document, contentChanges: [{}] } as never);
    await settle();

    ends[1]!({ found: false });
    await settle();
    ends[0]!({ found: true });
    await settle();

    expect(vscode.problems.get(document.uri.path)).toMatchObject([
      { message: 'The file "new.uml.yaml" of the reference "login" does not exist' },
    ]);
  });

  it('drops a check whose text has changed in the pause before the next one', async () => {
    const document = open(sequence('old.uml.yaml'));
    const ends = held();
    document.text = OTHER;
    vscode.events['changeText']!({ document, contentChanges: [{}] } as never);

    ends[0]!({ found: false });
    await vi.advanceTimersByTimeAsync(0);

    expect(codes()).toEqual([]);
  });

  it('gives a closed document no findings of a check that was still running', async () => {
    const document = open(sequence('other.uml.yaml'));
    const ends = held();

    vscode.events['close']!(document as never);
    ends[0]!({ found: false });
    await settle();

    expect(vscode.problems.has(document.uri.path)).toBe(false);
  });
});
