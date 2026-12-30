import type * as api from 'vscode';
import { openLinked } from './open-linked';
import { VIEW_TYPE, Views } from './views';

/** VS Code with a remote file system, its tabs and the commands it was given. */
const vscode = vi.hoisted(() => {
  class TabInputCustom {
    constructor(
      readonly uri: unknown,
      readonly viewType: string,
    ) {}
  }
  const state = {
    /** By address: the type of a file, or the code of the error that `stat` fails with. */
    entries: {} as Record<string, number | string>,
    folder: undefined as unknown,
    groups: [] as { viewColumn: number; tabs: { input: unknown }[] }[],
    commands: [] as unknown[][],
  };
  return {
    state,
    api: {
      FileType: { Unknown: 0, File: 1, Directory: 2, SymbolicLink: 64 },
      TabInputCustom,
      TabInputText: class {},
      commands: { executeCommand: async (...args: unknown[]) => void state.commands.push(args) },
      window: {
        tabGroups: {
          onDidChangeTabs: () => ({ dispose: () => {} }),
          get all() {
            return state.groups;
          },
        },
      },
      workspace: {
        getWorkspaceFolder: () => state.folder,
        fs: {
          stat: async (uri: unknown) => {
            const entry = state.entries[String(uri)] ?? 'FileNotFound';
            if (typeof entry === 'number') return { type: entry };
            throw Object.assign(new Error(`${entry}: ${String(uri)}`), { code: entry });
          },
        },
      },
    },
  };
});
vi.mock('vscode', () => vscode.api);

const HOST = 'vscode-remote://ssh+box';
const uriOf = (path: string): api.Uri =>
  ({
    path,
    with: ({ path: other }: { path: string }) => uriOf(other),
    toString: () => `${HOST}${path}`,
  }) as api.Uri;

const document = { uri: uriOf('/ws/docs/a.uml.yaml'), isUntitled: false };
const { state } = vscode;
const open = (path: string, isUntitled = false) =>
  openLinked({ ...document, isUntitled }, path, new Views());
/** The addresses that were opened, and how. */
const opened = () =>
  state.commands.map(([command, uri, ...rest]) => [command, String(uri), ...rest]);

beforeEach(() => {
  state.entries = {
    [`${HOST}/ws/docs`]: 2,
    [`${HOST}/ws/docs/b.uml.yaml`]: 1,
    [`${HOST}/ws/top.uml.yaml`]: 1,
    [`${HOST}/ws/docs/link.uml.yaml`]: 1 | 64,
    [`${HOST}/ws/docs/locked.uml.yaml`]: 'NoPermissions',
    [`${HOST}/ws/docs/b.uml.yaml/c.uml.yaml`]: 'FileNotADirectory',
    [`${HOST}/ws/docs/offline.uml.yaml`]: 'Unavailable',
  };
  state.folder = { uri: uriOf('/ws') };
  state.groups = [];
  state.commands = [];
});

describe('openLinked', () => {
  it('opens a file of the file system of the document as a diagram, in a tab that stays', async () => {
    await open('../top.uml.yaml');

    expect(opened()).toEqual([
      ['vscode.openWith', `${HOST}/ws/top.uml.yaml`, VIEW_TYPE, { preview: false }],
    ]);
  });

  it('shows the diagram where it is open already', async () => {
    const { TabInputCustom } = vscode.api;
    const input = new TabInputCustom(uriOf('/ws/docs/b.uml.yaml'), VIEW_TYPE);
    state.groups = [
      { viewColumn: 1, tabs: [] },
      { viewColumn: 2, tabs: [{ input }] },
    ];

    await open('b.uml.yaml');

    expect(opened()).toEqual([
      [
        'vscode.openWith',
        `${HOST}/ws/docs/b.uml.yaml`,
        VIEW_TYPE,
        { preview: false, viewColumn: 2 },
      ],
    ]);
  });

  it('stays in the folder of a document without a workspace folder', async () => {
    state.folder = undefined;

    await expect(open('../top.uml.yaml')).rejects.toMatchObject({ code: 'denied' });
    await open('b.uml.yaml');
    expect(opened()).toHaveLength(1);
  });

  it.each([
    ['link.uml.yaml', 'denied'],
    ['locked.uml.yaml', 'denied'],
    ['gone.uml.yaml', 'not-found'],
    ['b.uml.yaml/c.uml.yaml', 'not-found'],
    ['offline.uml.yaml', 'Unavailable'],
  ])('opens nothing for %s, and says why: %s', async (path, code) => {
    await expect(open(path)).rejects.toMatchObject({ code });
    expect(state.commands).toEqual([]);
  });

  it('opens nothing from a document that was never saved', async () => {
    await expect(open('b.uml.yaml', true)).rejects.toMatchObject({ code: 'denied' });
    expect(state.commands).toEqual([]);
  });
});
