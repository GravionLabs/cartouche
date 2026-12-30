import { matchesGlob } from 'node:path/posix';
import { fenceLanguages } from '@gravionlabs/cartouche-markdown';
import * as vscode from 'vscode';
import { kindRegistry } from './kinds';
import { DIAGRAM_FILE_GLOB, refreshPreviewOnChange } from './markdown-refresh';

const listeners = vi.hoisted(() => new Map<string, () => void>());

vi.mock('vscode', () => {
  const on = (event: string) => (listener: () => void) => {
    listeners.set(event, listener);
    return { dispose: () => listeners.delete(event) };
  };
  return {
    commands: { executeCommand: vi.fn<() => void>() },
    workspace: {
      createFileSystemWatcher: vi.fn<(glob: string) => object>(() => ({
        onDidChange: on('change'),
        onDidCreate: on('create'),
        onDidDelete: on('delete'),
        dispose: () => {},
      })),
    },
    Disposable: {
      from: (...all: { dispose(): void }[]) => ({
        dispose: () => all.forEach((one) => one.dispose()),
      }),
    },
  };
});

describe('DIAGRAM_FILE_GLOB', () => {
  it.each(fenceLanguages(kindRegistry))(
    'names the %s files, at the root and in folders',
    (fence) => {
      expect(matchesGlob(`a.${fence}.yaml`, DIAGRAM_FILE_GLOB)).toBe(true);
      expect(matchesGlob(`w/docs/a.${fence}.yaml`, DIAGRAM_FILE_GLOB)).toBe(true);
    },
  );

  it('names the YAML files of every kind', () => {
    for (const { filePatterns } of kindRegistry.all()) {
      const name = filePatterns[0]!.replace(/^\*/, 'a');
      expect({ name, watched: matchesGlob(name, DIAGRAM_FILE_GLOB) }).toEqual({
        name,
        watched: true,
      });
    }
  });

  it.each(['a.yaml', 'a.flow.json', 'a.flow.yaml.bak', 'flow.yaml'])('does not name %s', (name) => {
    expect(matchesGlob(name, DIAGRAM_FILE_GLOB)).toBe(false);
  });
});

describe('refreshPreviewOnChange', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('watches the diagram files of every fence language', () => {
    refreshPreviewOnChange().dispose();
    expect(vscode.workspace.createFileSystemWatcher).toHaveBeenCalledWith(DIAGRAM_FILE_GLOB);
  });

  it.each(['change', 'create', 'delete'])('renders the preview again after a %s', (event) => {
    const watching = refreshPreviewOnChange();
    listeners.get(event)!();
    vi.runAllTimers();
    expect(vscode.commands.executeCommand).toHaveBeenCalledExactlyOnceWith(
      'markdown.preview.refresh',
    );
    watching.dispose();
  });

  it('renders once for several changes of one save', () => {
    const watching = refreshPreviewOnChange();
    listeners.get('create')!();
    vi.advanceTimersByTime(50);
    listeners.get('change')!();
    listeners.get('change')!();
    vi.runAllTimers();
    expect(vscode.commands.executeCommand).toHaveBeenCalledTimes(1);
    watching.dispose();
  });

  it('renders nothing once disposed', () => {
    const watching = refreshPreviewOnChange();
    listeners.get('change')!();
    watching.dispose();
    vi.runAllTimers();
    expect(vscode.commands.executeCommand).not.toHaveBeenCalled();
  });
});
