import { importCommands } from './import-command';

/** A VS Code with these files, which notes what the command does. */
const vscode = vi.hoisted(() => {
  class Uri {
    readonly scheme: string = 'file';
    constructor(readonly path: string) {}
    get fsPath() {
      return this.path;
    }
    static joinPath(base: Uri, name: string) {
      const path = name === '..' ? base.path.replace(/\/[^/]*$/, '') : `${base.path}/${name}`;
      return new Uri(path);
    }
    with({ scheme }: { scheme: string }) {
      return Object.assign(new Uri(this.path), { scheme });
    }
    toString() {
      return `${this.scheme}:${this.path}`;
    }
  }
  const files = new Map<string, string>();
  const registered = new Map<string, (...args: unknown[]) => Promise<void>>();
  const opened: { uri: Uri }[] = [];
  const errors: string[] = [];
  const warnings: string[] = [];
  return {
    files,
    registered,
    opened,
    errors,
    warnings,
    api: {
      Uri,
      Position: class {},
      WorkspaceEdit: class {
        insert() {}
      },
      Disposable: { from: () => ({ dispose: () => {} }) },
      commands: {
        registerCommand: (id: string, run: (...args: unknown[]) => Promise<void>) =>
          void registered.set(id, run),
        executeCommand: async () => {},
      },
      window: {
        showErrorMessage: async (message: string) => void errors.push(message),
        showWarningMessage: async (message: string) => void warnings.push(message),
      },
      workspace: {
        textDocuments: opened,
        openTextDocument: async (uri: Uri) => void opened.push({ uri }),
        applyEdit: async () => true,
        fs: {
          readFile: async ({ path }: Uri) => {
            const text = files.get(path);
            if (text === undefined) throw new Error('not there');
            return new TextEncoder().encode(text);
          },
          stat: async ({ path }: Uri) => {
            if (!files.has(path)) throw new Error('not there');
          },
        },
      },
    },
  };
});
vi.mock('vscode', () => vscode.api);

it('imports each selected file, and the others when one fails', async () => {
  vscode.files.set('/work/shop.mmd', 'erDiagram\n  A\n  style A fill:#f00\n');
  vscode.files.set('/work/bad.mmd', 'classDiagram\n  class Order {\n');
  vscode.files.set('/work/shop.sql', 'CREATE TABLE a (id int);');
  // A diagram of that name is there.
  vscode.files.set('/work/shop.er.yaml', '');
  const listed: string[] = [];
  importCommands({ ask: () => {} } as never, {
    list: (lines) => void listed.push(...lines),
    dispose: () => {},
  });
  const uris = ['bad.mmd', 'gone.sql', 'shop.mmd', 'shop.sql'].map(
    (name) => new vscode.api.Uri(`/work/${name}`),
  );

  await vscode.registered.get('cartouche.importFile')!(uris[0], uris);

  expect(vscode.opened.map(({ uri }) => uri.toString())).toEqual([
    'untitled:/work/shop-2.er.yaml',
    'untitled:/work/shop-3.er.yaml',
  ]);
  expect(vscode.errors).toEqual([
    expect.stringMatching(/^\/work\/bad\.mmd:\d+:\d+: /),
    'Could not import /work/gone.sql: not there',
  ]);
  expect(listed).toEqual(['/work/shop.mmd: Styles are left out.']);
  expect(vscode.warnings).toEqual(['Importing gave 1 warning, listed in the output "Cartouche".']);
});
