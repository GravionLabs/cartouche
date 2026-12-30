import { readFileSync } from 'node:fs';
import { exportCommand } from './export-command';
import { kindRegistry } from './kinds';
import { Views, VIEW_TYPE } from './views';

/** What the commands ask of VS Code, with another diagram in the active tab than the one clicked. */
const vscode = vi.hoisted(() => {
  class Uri {
    constructor(readonly path: string) {}
    toString() {
      return `file://${this.path}`;
    }
  }
  class TabInputText {
    constructor(readonly uri: Uri) {}
  }
  const registered = new Map<string, (arg: unknown) => Promise<void>>();
  const executed: unknown[][] = [];
  const opened: Uri[] = [];
  return {
    registered,
    executed,
    opened,
    api: {
      Uri,
      TabInputText,
      TabInputCustom: class {},
      commands: {
        registerCommand: (id: string, run: (arg: unknown) => Promise<void>) => {
          registered.set(id, run);
          return { dispose: () => {} };
        },
        executeCommand: async (...args: unknown[]) => void executed.push(args),
      },
      window: {
        tabGroups: {
          onDidChangeTabs: () => ({ dispose: () => {} }),
          activeTabGroup: {
            activeTab: { input: new TabInputText(new Uri('/work/active.uml.yaml')) },
          },
        },
        showQuickPick: async () => undefined,
      },
      workspace: {
        openTextDocument: async (uri: Uri) => {
          opened.push(uri);
          return { getText: () => 'kind: class-diagram\nversion: 1\nname: Clicked\n' };
        },
      },
    },
  };
});
vi.mock('vscode', () => vscode.api);

const clicked = new vscode.api.Uri('/work/clicked.er.yaml');
const COMMANDS = ['cartouche.showDiagram', 'cartouche.showText', 'cartouche.export'];

beforeEach(() => {
  vscode.executed.splice(0);
  vscode.opened.splice(0);
});

describe('the context menu of the Explorer', () => {
  const { contributes } = JSON.parse(
    readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
  ) as { contributes: { menus: Record<string, { command: string; when: string }[]> } };
  const entries = contributes.menus['explorer/context']!;

  it('offers cartouche.classDiagramFromCode on folders and C# files', () => {
    const when = entries.find(({ command }) => command === 'cartouche.classDiagramFromCode')?.when;
    expect(when).toBe('explorerResourceIsFolder || resourceExtname == .cs');
  });

  it.each(COMMANDS)('offers %s on diagram files only', (command) => {
    const when = entries.find((entry) => entry.command === command)?.when;
    const [, folder, pattern] = /^(.*) && resourceFilename =~ \/(.*)\/$/.exec(when ?? '') ?? [];
    expect(folder).toBe('!explorerResourceIsFolder');
    const names = new RegExp(pattern!);
    const diagrams = kindRegistry
      .all()
      .map(({ filePatterns }) => filePatterns[0]!.replaceAll('*', 'shop'));
    for (const name of diagrams) expect(name).toMatch(names);
    for (const name of ['shop.yaml', 'shop.uml.json', 'shop.er.yaml.bak', 'shopuml.yaml']) {
      expect(name).not.toMatch(names);
    }
  });
});

describe('a command called with the address of a file', () => {
  it.each([
    ['cartouche.showDiagram', VIEW_TYPE],
    ['cartouche.showText', 'default'],
  ])('%s opens that file', async (command, view) => {
    new Views().register();
    await vscode.registered.get(command)!(clicked);
    expect(vscode.executed).toEqual([['vscode.openWith', clicked, view]]);
  });

  it('cartouche.export exports that file', async () => {
    await exportCommand(clicked, () => Promise.reject(new Error('not asked for')));
    expect(vscode.opened).toEqual([clicked]);
  });
});
