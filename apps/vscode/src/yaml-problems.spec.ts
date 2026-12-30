import { YamlProblems } from './yaml-problems';

/** What `YamlProblems` asks of VS Code while it checks the documents that are open. */
const vscode = vi.hoisted(() => {
  const listener = () => ({ dispose: () => {} });
  const documents: unknown[] = [];
  const problems = new Map<string, unknown[]>();
  const workspace = { holds: true, changed: () => {} };
  return {
    documents,
    problems,
    workspace,
    api: {
      DiagnosticSeverity: { Error: 0, Warning: 1, Information: 2 },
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
      Disposable: { from: () => ({ dispose: () => {} }) },
      languages: {
        createDiagnosticCollection: () => ({
          set: (uri: { path: string }, found: unknown[]) => problems.set(uri.path, found),
          delete: (uri: { path: string }) => problems.delete(uri.path),
        }),
      },
      window: { tabGroups: { onDidChangeTabs: listener } },
      workspace: {
        textDocuments: documents,
        getWorkspaceFolder: () => (workspace.holds ? {} : undefined),
        createFileSystemWatcher: () => ({ onDidDelete: listener, onDidCreate: listener }),
        onDidChangeWorkspaceFolders: (changed: () => void) => {
          workspace.changed = changed;
          return listener();
        },
        onDidDeleteFiles: listener,
        onDidRenameFiles: listener,
        onDidOpenTextDocument: listener,
        onDidChangeTextDocument: listener,
        onDidCloseTextDocument: listener,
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
