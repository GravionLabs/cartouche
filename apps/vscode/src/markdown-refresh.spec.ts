import * as vscode from 'vscode';
import { DIAGRAM_FILE_GLOB } from './kinds';
import { refreshPreviewOnChange } from './markdown-refresh';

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
