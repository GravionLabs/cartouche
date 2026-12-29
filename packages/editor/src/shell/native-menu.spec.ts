import { ApplicationRef } from '@angular/core';
import { isolateHistory } from '@codemirror/commands';
import { EditorView } from '@codemirror/view';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Canvas } from '../canvas/canvas';
import { DocumentRegistry } from '../documents/document-registry';
import type { DocumentStore } from '../documents/document-store';
import { provideEditorKinds } from '../documents/editor-kind';
import { addBox, boxEditor, boxKind, type Boxes } from '../documents/testing-kind';
import { HOST_ABILITIES, type HostAbility, type MenuCommand } from '../host/host';
import { HOST } from '../host/host-token';
import { MemoryHost } from '../host/memory-host';
import { Selection } from '../documents/view-state';
import { SAME_PRESS } from '../shortcuts/key-runs';
import { ExportPreference } from './export-preference';
import { type PngOptions, SVG_TO_PNG } from './png';
import { provideMemoryStorage } from '../testing/memory-storage';
import { SourcePanelState } from './source-panel-state';
import { DocumentFiles } from './document-files';
import { Shell } from './shell';

// jsdom has no ResizeObserver; f-flow uses it to track node sizes.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

// Nor the places of a text, which CodeMirror measures.
if (!('getClientRects' in Range.prototype)) {
  Object.assign(Range.prototype, { getClientRects: () => [] });
}

const kind = {
  ...boxKind,
  filePatterns: ['*.boxes'],
  parse: (text: string) => {
    const { title, boxes } = JSON.parse(text) as Boxes;
    return { model: { title, boxes }, notes: [] as string[] };
  },
  serialize: ({ title, boxes }: Boxes) => JSON.stringify({ kind: 'boxes', title, boxes }),
  svg: (model: Boxes) => `<svg>${model.boxes.join()}</svg>`,
  part: (model: Boxes, ids: readonly string[]) => {
    const boxes = model.boxes.filter((box) => ids.includes(box));
    return boxes.length > 0 ? { ...model, boxes } : undefined;
  },
};
const editor = { ...boxEditor, load: async () => ({ ...(await boxEditor.load()), kind }) };
const text = kind.serialize({ title: 't', boxes: ['a'] });
const A = 'a.boxes';
const B = 'b.boxes';

describe('the native menu and the recent files', () => {
  let host: MemoryHost;
  let fixture: ComponentFixture<Shell>;
  let registry: DocumentRegistry;
  let files: DocumentFiles;
  let drawn: string[];
  let pngOptions: (PngOptions | undefined)[];
  let reducedTo: number | undefined;

  const setUp = async (abilities?: readonly HostAbility[]) => {
    host = new MemoryHost({ abilities, files: { [A]: text, [B]: text } });
    drawn = [];
    reducedTo = undefined;
    pngOptions = [];
    const toPng = async (svg: string, how?: PngOptions) => {
      drawn.push(svg);
      pngOptions.push(how);
      return { content: new Uint8Array([137]), reducedTo };
    };
    TestBed.configureTestingModule({
      providers: [
        provideMemoryStorage(),
        { provide: HOST, useValue: host },
        { provide: SVG_TO_PNG, useValue: toPng },
        provideEditorKinds(editor),
      ],
    });
    registry = TestBed.inject(DocumentRegistry);
    files = TestBed.inject(DocumentFiles);
    fixture = TestBed.createComponent(Shell);
    await settle();
  };
  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
    await TestBed.inject(ApplicationRef).whenStable();
  };
  const open = async (...names: string[]) => {
    host.pickNext(...names);
    await files.open();
    await settle();
  };
  const command = (id: string): MenuCommand | undefined =>
    host.commands.find((candidate) => candidate.id === id);
  const click = async (id: string) => {
    command(id)!.run();
    await settle();
  };
  const press = async (key: string) => {
    const init = { key, ctrlKey: true, bubbles: true, cancelable: true };
    document.body.dispatchEvent(new KeyboardEvent('keydown', init));
    await settle();
  };
  const store = () => registry.active()!.store as DocumentStore<Boxes>;
  const boxes = () => store().model().boxes;
  const change = async (box: string) => {
    store().apply(addBox(box));
    await settle();
  };
  const element = () => fixture.nativeElement as HTMLElement;
  const recent = () =>
    [...element().querySelectorAll<HTMLButtonElement>('[data-recent]')].map((one) =>
      one.textContent?.trim(),
    );

  it('hands the commands with label, keys and whether they are possible to the host', async () => {
    await setUp();

    expect(command('new:boxes')?.group).toBe('File');
    expect(command('open')).toMatchObject({ label: 'Open…', shortcut: 'Mod+O', enabled: true });
    expect(command('save')).toBeUndefined();
    expect(command('undo')?.enabled).toBe(false);

    await open(A);
    expect(command('save')).toMatchObject({ label: 'Save', shortcut: 'Mod+S' });
    expect(command('undo')).toMatchObject({ shortcut: 'Mod+Z', enabled: false });

    await change('b');
    expect(command('undo')?.enabled).toBe(true);

    registry.close(registry.activeId()!);
    await settle();
    expect(command('save')).toBeUndefined();
  });

  it('runs a command of the menu', async () => {
    await setUp();
    await open(A);
    await change('b');

    await click('save');
    expect(JSON.parse(host.readFile(A)!).boxes).toEqual(['a', 'b']);

    await click('undo');
    expect(boxes()).toEqual(['a']);

    await click('tab-close');
    // Undone after saving: the question comes first, and nothing answers it.
    expect(host.questions).toHaveLength(1);
    expect(registry.documents()).toHaveLength(1);
  });

  it('copies the picture of the selection, else of the whole diagram', async () => {
    await setUp();
    expect(command('copy-picture')).toBeUndefined();
    await open(A);
    await change('b');
    expect(command('copy-picture')).toMatchObject({ label: 'Copy Picture', group: 'Edit' });

    await click('copy-picture');
    expect(drawn).toEqual(['<svg>a,b</svg>']);
    expect(host.clipboard).toEqual({ image: new Uint8Array([137]) });

    registry.active()!.injector.get(Selection).set(['b']);
    await settle();
    await click('copy-picture');
    // A selection the kind can draw no part of leaves the whole diagram.
    registry.active()!.injector.get(Selection).set(['gone']);
    await settle();
    await click('copy-picture');

    expect(drawn.slice(1)).toEqual(['<svg>b</svg>', '<svg>a,b</svg>']);
  });

  it('zooms to the selection, only while there is one', async () => {
    await setUp();
    await open(A);
    expect(command('zoom-selection')).toMatchObject({
      label: 'Zoom to Selection',
      group: 'View',
      shortcut: 'Z',
      enabled: false,
    });
    const fit = vi.spyOn(Canvas.prototype, 'fitSelection').mockImplementation(() => {});

    registry.active()!.injector.get(Selection).set(['a']);
    await settle();
    expect(command('zoom-selection')?.enabled).toBe(true);
    await click('zoom-selection');

    expect(fit).toHaveBeenCalledOnce();
    fit.mockRestore();
  });

  it('names the picture of the command in its messages', async () => {
    await setUp();
    await open(A);
    registry.active()!.injector.get(Selection).set(['a']);
    await settle();
    reducedTo = 0.5;

    await click('copy-picture');
    expect(store().notice()).toContain('"a-selection.png" is reduced to 0.50 times');

    vi.spyOn(host, 'copy').mockRejectedValue(new Error('No.'));
    await click('copy-picture');
    expect(files.messages().map(({ text }) => text)).toEqual([
      '"a-selection.png" could not be copied: No.',
    ]);
  });

  it('copies the picture with the choice of the export menu', async () => {
    await setUp();
    await open(A);
    const preference = TestBed.inject(ExportPreference);
    preference.setTheme('dark');
    preference.setBackground('none');
    preference.setScale(1);

    const draws = vi.spyOn(kind, 'svg');

    await click('copy-picture');

    expect(draws.mock.calls.map((call) => call.slice(1))).toEqual([
      [{ theme: 'dark', background: 'none' }],
    ]);
    draws.mockRestore();
    expect(pngOptions).toEqual([{ scale: 1, onWhite: false }]);
  });

  it('has no command to copy the picture where the host takes none', async () => {
    await setUp(['files', 'native-menu']);
    await open(A);

    expect(command('save')).toBeDefined();
    expect(command('copy-picture')).toBeUndefined();
  });

  it('leaves undo to a text field that has the focus', async () => {
    await setUp();
    await open(A);
    await change('b');
    const execCommand = vi.fn<(id: string) => boolean>(() => true);
    document.execCommand = execCommand;
    const field = document.body.appendChild(document.createElement('input'));
    field.focus();
    await settle();

    await click('undo');

    expect(execCommand).toHaveBeenCalledWith('undo');
    expect(boxes()).toEqual(['a', 'b']);
    // Possible in the field although the diagram has nothing to redo.
    expect(command('redo')?.enabled).toBe(true);
    field.remove();
  });

  it('undoes and redoes in the source editor with its own history', async () => {
    await setUp();
    await open(A);
    const execCommand = vi.fn<(id: string) => boolean>(() => true);
    document.execCommand = execCommand;
    TestBed.inject(SourcePanelState).setOpen(true);
    await vi.waitFor(async () => {
      await settle();
      expect(element().querySelector('.cm-content')).not.toBeNull();
    });
    const content = element().querySelector<HTMLElement>('.cm-content')!;
    const view = EditorView.findFromDOM(content)!;
    // jsdom does not focus an editable element by itself.
    content.tabIndex = 0;
    content.focus();
    const original = view.state.doc.toString();
    const insert = async (added: string) => {
      view.dispatch({ changes: { from: view.state.doc.length, insert: added } });
      await settle();
    };
    const key = async () => {
      const init = { key: 'z', keyCode: 90, ctrlKey: true, bubbles: true, cancelable: true };
      content.dispatchEvent(new KeyboardEvent('keydown', init));
      await settle();
    };
    const now = vi.spyOn(performance, 'now').mockReturnValue(1000);
    await insert(' ');
    // Later than the time within which CodeMirror joins changes into one step.
    view.dispatch({ annotations: isolateHistory.of('before') });
    await insert('\n');

    await click('undo');
    expect(view.state.doc.toString()).toBe(`${original} `);
    await click('redo');
    expect(view.state.doc.toString()).toBe(`${original} \n`);
    expect(execCommand).not.toHaveBeenCalled();

    // One press that the menu and the editor both hear undoes one step, whichever is first.
    now.mockReturnValue(2000);
    await click('undo');
    await key();
    expect(view.state.doc.toString()).toBe(`${original} `);
    now.mockReturnValue(3000);
    await click('redo');
    now.mockReturnValue(4000);
    await key();
    await click('undo');
    expect(view.state.doc.toString()).toBe(`${original} `);
    now.mockRestore();
  });

  it('runs a shortcut once when both the page and the menu hear it', async () => {
    await setUp();
    await open(A);
    await change('b');
    await change('c');
    const now = vi.spyOn(performance, 'now').mockReturnValue(1000);

    await press('z');
    await click('undo');
    expect(boxes()).toEqual(['a', 'b']);

    // Later it is another press.
    now.mockReturnValue(1000 + SAME_PRESS);
    await click('undo');
    expect(boxes()).toEqual(['a']);
    // The other way round as well.
    await press('z');
    expect(boxes()).toEqual(['a']);
    now.mockRestore();
  });

  it('lists the recent files in the menu and on the empty page, and opens one', async () => {
    await setUp();
    expect(recent()).toEqual([]);

    await open(A, B);
    expect(host.commands.filter(({ group }) => group === 'Recent').map((c) => c.label)).toEqual([
      B,
      A,
    ]);
    for (const { id } of registry.documents()) registry.close(id);
    await settle();
    expect(recent()).toEqual([B, A]);

    element().querySelectorAll<HTMLButtonElement>('[data-recent]')[1]!.click();
    await settle();
    expect(registry.active()?.store.name()).toBe(A);

    await click(`recent:${B}`);
    expect(registry.active()?.store.name()).toBe(B);
  });

  it('removes a file that is gone after a message', async () => {
    await setUp();
    await open(A);
    registry.close(registry.activeId()!);
    host.removeFile(A);
    await settle();

    await click(`recent:${A}`);

    expect(files.messages().map((message) => message.text)).toEqual([
      `"${A}" no longer exists and was removed from the recent files.`,
    ]);
    expect(command(`recent:${A}`)).toBeUndefined();
    expect(recent()).toEqual([]);
  });

  it('brings a file that is open already to the front, with its changes', async () => {
    await setUp();
    await open(A);
    await change('b');
    await open(B);

    host.requestOpen(A);
    await settle();

    expect(registry.documents()).toHaveLength(2);
    expect(registry.active()?.store.name()).toBe(A);
    expect(boxes()).toEqual(['a', 'b']);
  });

  it('leaves a host without menu and recent files alone', async () => {
    await setUp(
      HOST_ABILITIES.filter(
        (one) => one !== 'native-menu' && one !== 'recent-files' && one !== 'document-session',
      ),
    );
    await open(A);
    registry.close(registry.activeId()!);
    await settle();

    expect(host.commands).toEqual([]);
    expect(recent()).toEqual([]);
  });
});
