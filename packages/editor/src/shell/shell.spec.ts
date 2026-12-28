import { ApplicationRef, inject, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import {
  FCanvasComponent,
  FDraggableDirective,
  FFlowComponent,
  FSelectionChangeEvent,
  FZoomDirective,
} from '@foblex/flow';
import { Canvas } from '../canvas/canvas';
import { CanvasControls } from '../canvas/canvas-controls';
import { DocumentRegistry } from '../documents/document-registry';
import { DocumentStore } from '../documents/document-store';
import { type CommandContribution, provideEditorKinds } from '../documents/editor-kind';
import { addBox, BoxCanvas, boxEditor, type Boxes } from '../documents/testing-kind';
import { Selection } from '../documents/view-state';
import { HOST_ABILITIES } from '../host/host';
import { HOST } from '../host/host-token';
import { MemoryHost, type MemoryHostOptions } from '../host/memory-host';
import { CODE_EDITOR_FACTORY, type CodeEditorOptions } from '../source/code-editor';
import { TestingProgram } from './testing-program';
import { shortcut } from '../shortcuts/shortcuts';
import { MemoryStorage, provideMemoryStorage } from '../testing/memory-storage';

// jsdom has no ResizeObserver; f-flow uses it to track node sizes.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

describe('Shell', () => {
  let fixture: ComponentFixture<TestingProgram>;
  let element: HTMLElement;
  let registry: DocumentRegistry;
  let host: MemoryHost;
  let typing: CodeEditorOptions | undefined;

  let storage: MemoryStorage;

  beforeEach(async () => {
    storage = new MemoryStorage();
    host = new MemoryHost();
    typing = undefined;
    const codeEditor = async (_: HTMLElement, options: CodeEditorOptions) => {
      typing = options;
      const ignore = () => {};
      return {
        setText: ignore,
        showError: ignore,
        mark: ignore,
        scrollTo: ignore,
        reveal: ignore,
        destroy: ignore,
      };
    };
    TestBed.configureTestingModule({
      providers: [
        provideMemoryStorage(storage),
        { provide: HOST, useValue: host },
        { provide: CODE_EDITOR_FACTORY, useValue: codeEditor },
        provideEditorKinds(boxEditor),
      ],
    });
    registry = TestBed.inject(DocumentRegistry);
    fixture = TestBed.createComponent(TestingProgram);
    element = fixture.nativeElement;
    await settle();
  });

  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
    await TestBed.inject(ApplicationRef).whenStable();
  };
  const newButton = () => element.querySelector<HTMLButtonElement>('[data-file=new]');
  /** Through the dialog, as the user does from the page without a document. */
  const startEmpty = async () => {
    newButton()!.click();
    await settle();
    element.querySelector<HTMLButtonElement>('cx-new-dialog [data-start=empty]')!.click();
  };
  const create = async () => {
    const button = newButton();
    // With a document open, the button is in the header of the program.
    if (button) await startEmpty();
    else await registry.create(boxEditor);
    await settle();
    return registry.active()!;
  };
  const action = (id: string) =>
    element.querySelector<HTMLButtonElement>(`cx-editor-toolbar [data-action=${id}]`)!;
  const press = (key: string, init: KeyboardEventInit = {}, target: EventTarget = document.body) =>
    target.dispatchEvent(
      new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }),
    );
  const show = async (id: string) => {
    registry.activate(id);
    await settle();
  };
  const inside = <T>(token: new (...args: never[]) => T): T =>
    fixture.debugElement.query(By.directive(token)).injector.get(token);

  it('mounts only the editor of the active document, with its injector', async () => {
    expect(element.textContent).toContain('No document is open.');

    const first = await create();
    const second = await create();

    expect(element.querySelectorAll('cx-box-canvas')).toHaveLength(1);
    expect(element.querySelectorAll('cx-box-inspector')).toHaveLength(1);
    expect(inside(BoxCanvas).store).toBe(second.store);
    expect(element.querySelector('cx-box-inspector')?.textContent).toBe('Untitled 2');

    await show(first.id);

    expect(element.querySelectorAll('cx-box-canvas')).toHaveLength(1);
    expect(inside(BoxCanvas).store).toBe(first.store);
  });

  it('shows no card for the name of the diagram for a kind without details', async () => {
    await create();

    expect(element.querySelector('cx-diagram-details')).toBeNull();
  });

  it('keeps zoom, position and selection over a change of tab', async () => {
    const first = await create();
    const canvas = inside(FCanvasComponent);
    canvas.transform.position = { x: 120, y: 80 };
    canvas.transform.scaledPosition = { x: 5, y: -10 };
    canvas.transform.scale = 1.5;
    inside(BoxCanvas).selection.set(['b']);
    await settle();
    await vi.waitFor(() => {
      expect(inside(FFlowComponent).getSelection().fNodeIds).toEqual(['b']);
    });

    const second = await create();
    expect(inside(FCanvasComponent).getScale()).not.toBe(1.5);
    expect(inside(FFlowComponent).getSelection().fNodeIds).toEqual([]);

    await show(first.id);

    // f-flow draws, and then selects, a few timers later.
    await vi.waitFor(() => {
      expect(inside(FFlowComponent).getSelection().fNodeIds).toEqual(['b']);
    });
    const restored = inside(FCanvasComponent);
    expect(restored.getScale()).toBe(1.5);
    expect(restored.getPosition()).toEqual({ x: 125, y: 70 });
    expect(second.injector.get(Selection).ids()).toEqual([]);
  });

  it('keeps what f-flow reports as selected', async () => {
    const document = await create();

    inside(FDraggableDirective).fSelectionChange.emit(new FSelectionChangeEvent(['a'], [], []));

    expect(document.injector.get(Selection).ids()).toEqual(['a']);
  });

  it('says so when a document cannot be made', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(boxEditor, 'load').mockRejectedValueOnce(new Error('offline'));

    await create().catch(() => undefined);

    expect(element.querySelector('[role=alert]')?.textContent).toContain('could not be created');
    expect(registry.documents()).toEqual([]);
  });

  it('shows the icon, one sentence and the actions without a document', async () => {
    fixture.componentRef.setInput('icon', 'icon.svg');
    await settle();

    expect(element.querySelector('.empty img')?.getAttribute('src')).toBe('icon.svg');
    expect(newButton()).toBeDefined();
    expect(element.querySelector('cx-document-tabs, cx-editor-toolbar')).toBeNull();

    await startEmpty();
    await settle();

    expect(element.querySelector('.empty')).toBeNull();
    expect(element.querySelector('cx-document-tabs')).not.toBeNull();
    expect(element.querySelector('[role=toolbar] [data-action=undo]')).not.toBeNull();
  });

  it('leaves out the name, the recent files and the samples it has nothing for', async () => {
    expect(element.querySelector('.empty h1')).toBeNull();
    expect(element.querySelector('.recent')).toBeNull();
    expect(element.querySelector('.samples')).toBeNull();
  });

  describe('the start page', () => {
    const load = vi.fn<() => Promise<string>>(async () => 'Shop\nx\ny');
    const sample = (id: string, name: string) => ({ id, name, description: '', load });
    const withSamples = {
      ...boxEditor,
      samples: [sample('shop', 'Web shop'), sample('other', 'Other')],
    };
    const without = { ...boxEditor, id: 'bare', label: 'bare diagram' };

    const start = async (options?: MemoryHostOptions) => {
      TestBed.resetTestingModule();
      load.mockClear();
      host = new MemoryHost(options);
      TestBed.configureTestingModule({
        providers: [
          provideMemoryStorage(storage),
          { provide: HOST, useValue: host },
          provideEditorKinds(without, withSamples),
        ],
      });
      registry = TestBed.inject(DocumentRegistry);
      fixture = TestBed.createComponent(TestingProgram);
      element = fixture.nativeElement;
      await settle();
    };
    const tiles = () => [...element.querySelectorAll<HTMLButtonElement>('.empty [data-sample]')];

    it('has the name of the program, New, Open and one sample per kind that has one', async () => {
      await start();
      fixture.componentRef.setInput('name', 'Cartouche');
      await settle();

      expect(element.querySelector('.empty h1')?.textContent).toBe('Cartouche');
      expect(element.querySelector('.empty [data-file=new]')).not.toBeNull();
      expect(element.querySelector('.empty [data-file=open]')).not.toBeNull();
      expect(tiles()).toHaveLength(1);
      expect(tiles()[0]!.textContent).toContain('Web shop');
      expect(tiles()[0]!.textContent).toContain(boxEditor.label);
      expect(load).not.toHaveBeenCalled();
    });

    it('opens a sample as one unsaved copy, also when it is clicked twice', async () => {
      await start();

      tiles()[0]!.click();
      tiles()[0]!.click();
      await settle();

      expect(registry.documents()).toHaveLength(1);
      expect(registry.active()!.store.model()).toEqual({ title: 'Shop', boxes: ['x', 'y'] });
      expect(registry.active()!.store.dirty()).toBe(true);
      expect(element.querySelector('.empty')).toBeNull();
    });

    it('says so when a sample cannot be loaded, and can open it afterwards', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      await start();
      load.mockRejectedValueOnce(new Error('offline'));

      tiles()[0]!.click();
      await settle();
      expect(element.querySelector('[role=alert]')?.textContent).toContain('could not be created');

      tiles()[0]!.click();
      await settle();
      expect(registry.documents()).toHaveLength(1);
    });

    it('leaves the recent files out for a host that keeps none', async () => {
      await start({ abilities: HOST_ABILITIES.filter((ability) => ability !== 'recent-files') });

      expect(element.querySelector('.empty')).not.toBeNull();
      expect(element.querySelector('.recent')).toBeNull();
    });
  });

  it('holds the actions that work for every kind, named and in order', async () => {
    await create();

    const buttons = [...element.querySelectorAll('cx-editor-toolbar button')];
    expect(buttons.map((button) => button.getAttribute('aria-label'))).toEqual([
      'Undo',
      'Redo',
      'Grid: shown, normal',
      'Problems: No problems',
      'View mode',
      'Zoom in',
      'Zoom out',
      'Fit to screen',
      'Zoom to selection',
      'Full screen',
      'Keyboard shortcuts',
    ]);
    // Undo and redo, the problems and the view.
    expect(element.querySelectorAll('cx-editor-toolbar .divider')).toHaveLength(2);
  });

  it('tells the canvas of a document that its toolbar floats over it', async () => {
    const panels = (id: string) => [
      ...registry
        .documents()
        .find((document) => document.id === id)!
        .injector.get(CanvasControls)
        ['panels'].keys(),
    ];
    const toolbar = () => element.querySelector('cx-editor-toolbar')!;
    const first = await create();
    expect(panels(first.id)).toContain(toolbar());

    const gone = toolbar();
    const second = await create();

    expect(panels(second.id)).toContain(toolbar());
    expect(panels(first.id)).not.toContain(gone);
  });

  it('shows that full screen is on, and keeps its name', async () => {
    await create();
    const button = () => action('full-screen');
    expect(button().getAttribute('aria-pressed')).toBe('false');
    expect(button().hasAttribute('data-on')).toBe(false);

    const change = async (element: Element | null) => {
      Object.defineProperty(document, 'fullscreenElement', {
        configurable: true,
        get: () => element,
      });
      document.dispatchEvent(new Event('fullscreenchange'));
      await settle();
    };
    await change(document.documentElement);
    expect(button().getAttribute('aria-label')).toBe('Full screen');
    expect(button().getAttribute('aria-pressed')).toBe('true');
    expect(button().hasAttribute('data-on')).toBe(true);

    await change(null);
    expect(button().getAttribute('aria-pressed')).toBe('false');
    Reflect.deleteProperty(document, 'fullscreenElement');
  });

  it('switches the view mode with its button and with V, and starts without it', async () => {
    await create();
    const on = () => [
      action('view-mode').getAttribute('aria-pressed'),
      element.querySelector('cx-canvas')!.classList.contains('cx-view-mode'),
    ];
    expect(on()).toEqual(['false', false]);

    action('view-mode').click();
    await settle();
    expect(on()).toEqual(['true', true]);
    // Nothing about it is kept for the next start.
    expect([...storage.values].join()).not.toContain('view-mode');

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'v', bubbles: true }));
    await settle();
    expect(on()).toEqual(['false', false]);
  });

  it('gives its buttons 34 by 34 px and only switches the pressed state of switches', async () => {
    await create();
    for (const id of ['undo', 'zoom-in', 'shortcuts']) {
      const style = getComputedStyle(action(id));
      expect([style.width, style.height]).toEqual(['34px', '34px']);
      expect(action(id).hasAttribute('aria-pressed')).toBe(false);
    }
  });

  it('shows the shortcut in the tooltip', async () => {
    await create();

    action('redo').dispatchEvent(new FocusEvent('focusin'));
    await settle();

    const tooltip = document.querySelector('[role=tooltip]');
    expect(tooltip?.textContent).toContain('Redo');
    expect(tooltip?.textContent).toContain('Shift');
    action('redo').dispatchEvent(new FocusEvent('focusout'));
  });

  it('undoes and redoes with the buttons and the keys, and disables what cannot be done', async () => {
    const document = await create();
    const store = document.store as DocumentStore<Boxes>;
    const boxes = () => store.model().boxes.length;
    expect(action('undo').getAttribute('aria-disabled')).toBe('true');
    expect(action('redo').getAttribute('aria-disabled')).toBe('true');

    store.apply(addBox('c'));
    await settle();
    expect(action('undo').hasAttribute('aria-disabled')).toBe(false);

    action('undo').click();
    await settle();
    expect(boxes()).toBe(2);
    action('redo').click();
    await settle();
    expect(boxes()).toBe(3);

    press('z', { ctrlKey: true });
    expect(boxes()).toBe(2);
    press('Z', { metaKey: true, shiftKey: true });
    expect(boxes()).toBe(3);
  });

  it('zooms and fits the canvas of the document, but not while the user types', async () => {
    await create();
    const zoom = inside(FZoomDirective);
    const zoomIn = vi.spyOn(zoom, 'zoomIn').mockImplementation(() => {});
    const zoomOut = vi.spyOn(zoom, 'zoomOut').mockImplementation(() => {});
    const fit = vi.spyOn(inside(FCanvasComponent), 'fitToScreen').mockImplementation(() => {});

    action('zoom-in').click();
    action('zoom-out').click();
    action('fit').click();
    press('+');
    press('-');
    press('0');
    const input = globalThis.document.body.appendChild(globalThis.document.createElement('input'));
    press('+', {}, input);
    input.remove();

    expect(zoomIn).toHaveBeenCalledTimes(2);
    expect(zoomOut).toHaveBeenCalledTimes(2);
    expect(fit).toHaveBeenCalledTimes(2);
  });

  it('zooms to the selection, which the button and the key can only with one', async () => {
    const open = await create();
    const fit = vi.spyOn(Canvas.prototype, 'fitSelection').mockImplementation(() => {});
    const button = () => action('zoom-selection');
    expect(button().getAttribute('aria-disabled')).toBe('true');
    button().click();
    press('z');
    expect(fit).not.toHaveBeenCalled();

    open.injector.get(Selection).set(['a']);
    await settle();
    expect(button().hasAttribute('aria-disabled')).toBe(false);
    button().click();
    press('z');

    expect(fit).toHaveBeenCalledTimes(2);
    fit.mockRestore();
  });

  it('keeps the row of the tabs for the tabs', async () => {
    await create();

    const row = element.querySelector('cx-shell .bar')!;
    expect([...row.children].map((child) => child.tagName.toLowerCase())).toEqual([
      'cx-document-tabs',
    ]);
  });

  it('disables Export without a document', async () => {
    const button = () => element.querySelector<HTMLButtonElement>('[data-action=export]')!;
    expect(button().disabled).toBe(true);
    expect(element.querySelector('.source-toggle')).toBeNull();

    await create();

    await vi.waitFor(() => expect(button().disabled).toBe(false));
  });

  it('opens the source panel for every document, and keeps its width', async () => {
    const first = await create();
    const panel = () => element.querySelector<HTMLElement>('cx-source-panel');
    const toggle = () => element.querySelector<HTMLButtonElement>('.source-toggle')!;
    expect(panel()).toBeNull();

    toggle().click();
    await settle();
    await vi.waitFor(() => expect(panel()?.textContent).toContain('Valid'));
    const resizer = element.querySelector('[role=separator][tabindex]')!;
    resizer.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    await settle();
    const set = () =>
      element.querySelector<HTMLElement>('.editor')!.style.getPropertyValue('--cx-source-width');
    const width = set();

    await create();
    await show(first.id);

    expect(toggle().getAttribute('aria-pressed')).toBe('true');
    expect(set()).toBe(width);
    expect(storage.read('cartouche.source-width')).toBe(width.replace('px', ''));

    panel()!.querySelector<HTMLButtonElement>('[aria-label="Close source"]')!.click();
    await settle();
    expect(panel()).toBeNull();
    expect(document.activeElement).toBe(toggle());
  });

  it('saves what was just typed in the source panel', async () => {
    await create();
    element.querySelector<HTMLButtonElement>('.source-toggle')!.click();
    await vi.waitFor(() => expect(typing).toBeDefined());

    typing!.onChange('Typed\nz');
    press('s', { ctrlKey: true });

    await vi.waitFor(() => expect(host.readFile('Untitled.boxes')).toBe('Typed\nz'));
  });

  it('adds what the kind contributes, in the order of the groups', async () => {
    const run = vi.fn<() => void>();
    const enabled = signal(false);
    const command = (id: string, group: CommandContribution['group']) => ({
      id,
      group,
      label: id,
      icon: 'M0 0h24v24z',
      enabled,
      run,
    });
    const module = await boxEditor.load();
    vi.spyOn(boxEditor, 'load').mockResolvedValueOnce({
      ...module,
      commands: () => {
        // It runs in the injector of its document.
        inject(DocumentStore);
        return [
          command('problems', 'problems'),
          command('layout', 'layout'),
          command('delete', 'edit'),
        ];
      },
    });
    await create();

    const ids = [...element.querySelectorAll('cx-editor-toolbar button')].map((button) =>
      button.getAttribute('data-action'),
    );
    expect(ids.slice(0, 5)).toEqual(['delete', 'undo', 'redo', 'layout', 'problems']);

    action('delete').click();
    expect(run).not.toHaveBeenCalled();
    enabled.set(true);
    await settle();
    action('delete').click();
    expect(run).toHaveBeenCalledOnce();
  });

  const help = () => element.querySelector<HTMLDialogElement>('cx-shortcuts-dialog dialog')!;
  const alt = (code: string) => press(code, { altKey: true, code });

  it('shows the shortcuts with ? and with the button of the toolbar', async () => {
    press('?');
    expect(help().open).toBe(true);
    help().open = false;

    await create();
    action('shortcuts').click();
    expect(help().open).toBe(true);
  });

  const listed = () => [...help().querySelectorAll('td')].map((cell) => cell.textContent);

  it('lists only what works then while no document is open', async () => {
    press('?');
    await settle();

    expect(listed()).toEqual(['Open a diagram', 'Command palette', 'Keyboard shortcuts']);
  });

  it('lists the shortcuts of the kind of the active document with the shared ones', async () => {
    const module = await boxEditor.load();
    vi.spyOn(boxEditor, 'load').mockResolvedValueOnce({
      ...module,
      shortcuts: [shortcut('stack', 'Edit', 'Stack the boxes', ['K'])],
    });
    const own = await create();
    expect(listed()).toContain('Stack the boxes');
    expect(listed()).toContain('Undo');

    const other = await create();
    expect(listed()).not.toContain('Stack the boxes');
    expect(listed()).toContain('Undo');

    registry.activate(own.id);
    await settle();
    expect(listed()).toContain('Stack the boxes');
    expect(other.id).not.toBe(own.id);
  });

  it('does nothing while the shortcuts are shown, or while the user types', async () => {
    const first = await create();
    const second = await create();
    const input = globalThis.document.body.appendChild(globalThis.document.createElement('input'));
    press('?', {}, input);
    press('1', { altKey: true, code: 'Digit1' }, input);
    press('w', { altKey: true, code: 'KeyW' }, input);
    input.remove();
    expect(help().open).toBe(false);
    expect(registry.documents()).toHaveLength(2);
    expect(registry.activeId()).toBe(second.id);

    help().open = true;
    alt('Digit1');
    expect(registry.activeId()).toBe(second.id);
    help().open = false;
    alt('Digit1');
    expect(registry.activeId()).toBe(first.id);
  });

  it('changes and closes the tab with Alt', async () => {
    const [first, second, third] = [await create(), await create(), await create()];
    const active = () => registry.activeId();

    alt('Digit2');
    expect(active()).toBe(second.id);
    alt('Digit8');
    expect(active()).toBe(second.id);
    alt('Digit9');
    expect(active()).toBe(third.id);
    alt('PageDown');
    expect(active()).toBe(first.id);
    alt('PageUp');
    expect(active()).toBe(third.id);
    alt('KeyW');
    await settle();
    expect(registry.documents().map((document) => document.id)).toEqual([first.id, second.id]);
  });

  it('selects everything and clears the selection', async () => {
    vi.spyOn((await boxEditor.load()).kind, 'layout').mockReturnValue({
      bounds: { x: 0, y: 0, width: 0, height: 0 },
      elements: new Map(['a', 'b'].map((id) => [id, { x: 0, y: 0, width: 1, height: 1 }])),
    });
    const document = await create();
    const selection = document.injector.get(Selection);

    press('a', { ctrlKey: true });
    expect(selection.ids()).toEqual(['a', 'b']);
    press('Escape');
    expect(selection.ids()).toEqual([]);
    vi.restoreAllMocks();
  });

  it('listens for the keys of the kind, delete included, and lists them', async () => {
    const remove = vi.fn<() => void>();
    const add = vi.fn<() => void>();
    const module = await boxEditor.load();
    vi.spyOn(boxEditor, 'load').mockResolvedValueOnce({
      ...module,
      commands: () => [
        { id: 'delete', label: 'Delete', icon: '', group: 'edit', run: remove },
        { id: 'add', label: 'Add a box', icon: '', group: 'edit', shortcut: 'N', run: add },
      ],
    });
    await create();

    press('Delete');
    press('Backspace');
    press('n');
    const input = globalThis.document.body.appendChild(globalThis.document.createElement('input'));
    press('Delete', {}, input);
    press('n', {}, input);
    input.remove();

    expect(remove).toHaveBeenCalledTimes(2);
    expect(add).toHaveBeenCalledOnce();
    expect(action('delete').getAttribute('aria-keyshortcuts')).toBe('Delete Backspace');
    expect(action('add').getAttribute('aria-keyshortcuts')).toBe('N');
    expect(help().textContent).toContain('Add a box');
  });

  it('leaves Delete on a tab to the tabs', async () => {
    const remove = vi.fn<() => void>();
    const module = await boxEditor.load();
    vi.spyOn(boxEditor, 'load').mockResolvedValueOnce({
      ...module,
      commands: () => [{ id: 'delete', label: 'Delete', icon: '', group: 'edit', run: remove }],
    });
    await create();

    press('Delete', {}, element.querySelector('[role=tab]')!);
    await settle();

    expect(remove).not.toHaveBeenCalled();
    expect(registry.documents()).toEqual([]);
  });

  it('says that a draft cannot be read, and offers to delete one that cannot be read', async () => {
    host.breakDraft('broken');
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideMemoryStorage(storage),
        { provide: HOST, useValue: host },
        provideEditorKinds(boxEditor),
      ],
    });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    fixture = TestBed.createComponent(TestingProgram);
    element = fixture.nativeElement;
    // Not before the drafts are there.
    fixture.detectChanges();
    expect(element.querySelector('.empty')).toBeNull();
    await settle();

    const banner = element.querySelector('cx-draft-banner')!;
    expect(banner.textContent).toContain('A saved draft could not be reopened');

    banner.querySelector<HTMLButtonElement>('[data-draft=delete]')!.click();
    await settle();

    expect(banner.querySelector('[data-draft=delete]')).toBeNull();
    await expect(host.drafts!.list()).resolves.toEqual([]);
  });
});
