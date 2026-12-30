import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { parseClassDiagram, type ClassDiagram } from '@gravionlabs/cartouche-uml';
import { Canvas } from '../../canvas/canvas';
import { ViewMode } from '../../canvas/view-mode';
import { DocumentRegistry, type OpenDocument } from '../../documents/document-registry';
import { provideEditorKinds } from '../../documents/editor-kind';
import { Selection } from '../../documents/view-state';
import { HOST } from '../../host/host-token';
import { MemoryHost } from '../../host/memory-host';
import { Shell } from '../../shell/shell';
import { classDiagramEditor } from './class-diagram-editor';

// jsdom has no ResizeObserver; f-flow uses it to track node sizes.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

const SAMPLE = `kind: class-diagram
version: 1
name: Orders
packages:
  - { id: domain, name: Domain }
  - id: other
    name: Other
    position: { x: 2000, y: 0 }
    size: { width: 600, height: 400 }
classes:
  - { id: order, name: Order, package: domain }
  - { id: line, name: Line, package: domain }
  - { id: clock, name: Clock }
relations:
  - { id: has, kind: composition, from: order, to: line }
`;

describe('class diagram context menu', () => {
  let fixture: ComponentFixture<Shell>;
  let element: HTMLElement;
  let registry: DocumentRegistry;
  let host: MemoryHost;
  let diagram: OpenDocument;

  const until = (check: () => void) => vi.waitFor(check, { timeout: 4000 });
  const model = () => diagram.store.model() as ClassDiagram;
  const selection = () => diagram.injector.get(Selection);
  const canvas = () => fixture.debugElement.query(By.directive(Canvas)).componentInstance as Canvas;

  beforeEach(async () => {
    host = new MemoryHost();
    TestBed.configureTestingModule({
      providers: [{ provide: HOST, useValue: host }, provideEditorKinds(classDiagramEditor)],
    });
    registry = TestBed.inject(DocumentRegistry);
    fixture = TestBed.createComponent(Shell);
    element = fixture.nativeElement;
    document.body.append(element);
    diagram = await registry.open(classDiagramEditor, {
      model: parseClassDiagram(SAMPLE),
      name: 'Orders',
    });
    await until(() => {
      if (!canvas()['rendered']()) throw new Error('not drawn yet');
    });
  });

  afterEach(() => {
    fixture.destroy();
    element.remove();
    clipboard(undefined);
  });

  /** The clipboard of the browser, with the permission to read it in this state. */
  function clipboard(state: PermissionState | undefined, text = ''): void {
    Object.defineProperty(navigator, 'permissions', {
      configurable: true,
      value: state && { query: async () => ({ state }) },
    });
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: state && { readText: async () => text },
    });
  }

  const entries = () => [...document.querySelectorAll<HTMLElement>('.hx-menu-item')];
  const labels = () => entries().map((item) => item.textContent!.trim());
  const disabled = () =>
    entries()
      .filter((item) => item.getAttribute('aria-disabled') === 'true')
      .map((item) => item.textContent!.trim());
  const choose = async (label: string) => {
    entries()
      .find((item) => item.textContent!.trim() === label)!
      .click();
    await until(() => expect(entries()).toEqual([]));
  };
  const rightClick = async (selector: string) => {
    element
      .querySelector(selector)!
      .dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    await until(() => expect(entries()).not.toEqual([]));
  };
  const onClass = (id: string) => rightClick(`cx-class-canvas [data-cx-id="${id}"]`);
  const onCanvas = () => rightClick('cx-class-canvas f-flow');

  const ELEMENT = [
    'Rename',
    'Add note',
    'Add frame',
    'Add to frame (needs a frame and an element outside it)',
    'Cut',
    'Copy',
    'Duplicate',
    'Delete',
    'Zoom to selection',
    'Copy picture',
  ];
  const CANVAS = ['Add class', 'Add package', 'Add note', 'Select all', 'Fit', 'Copy picture'];

  it('offers what can be done with an element', async () => {
    await onClass('clock');

    expect(labels()).toEqual(ELEMENT);
    expect(selection().ids()).toEqual(['clock']);
  });

  it('disables what cannot act on a relation', async () => {
    selection().set(['has']);
    element
      .querySelector('cx-class-canvas f-flow')!
      .dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ContextMenu', bubbles: true, cancelable: true }),
      );
    await until(() => expect(entries()).not.toEqual([]));

    expect(disabled()).toEqual([
      'Rename',
      'Add to frame (needs a frame and an element outside it)',
      'Cut',
      'Copy',
      'Duplicate',
    ]);
  });

  it('renames on the canvas', async () => {
    await onClass('clock');
    await choose('Rename');

    await until(() =>
      expect((document.activeElement as HTMLInputElement | null)?.value).toBe('Clock'),
    );
  });

  it('copies, cuts, duplicates and deletes', async () => {
    const copy = vi.spyOn(host, 'copy');
    await onClass('clock');
    await choose('Copy');
    expect(copy).toHaveBeenLastCalledWith({ text: expect.stringContaining('name: Clock') });

    await onClass('clock');
    await choose('Duplicate');
    await until(() => expect(model().classes).toHaveLength(4));

    await onClass('clock');
    await choose('Cut');
    await until(() => expect(model().classes).toHaveLength(3));

    await onClass('line');
    await choose('Delete');
    await until(() => expect(model().classes.map((c) => c.id)).not.toContain('line'));
    await until(() => expect(document.activeElement?.tagName).toBe('F-FLOW'));
  });

  it('keeps what it could not copy', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const copy = vi.spyOn(host, 'copy').mockRejectedValue(new Error('denied'));
    await onClass('clock');
    await choose('Cut');

    await until(() => expect(copy).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(model().classes).toHaveLength(3);
    vi.restoreAllMocks();
  });

  it('offers on the empty canvas what adds, and no Paste without the permission', async () => {
    clipboard('prompt', 'text');
    await onCanvas();

    expect(labels()).toEqual(CANVAS);
    await choose('Select all');
    expect(selection().ids()).toEqual(
      expect.arrayContaining(['order', 'line', 'clock', 'domain', 'other']),
    );
  });

  it('pastes where the clipboard can be read without a question', async () => {
    clipboard(
      'granted',
      'kind: class-diagram\nversion: 1\nname: X\nclasses:\n  - { id: tax, name: Tax }\n',
    );
    await onCanvas();
    expect(labels()).toContain('Paste');
    await choose('Paste');

    await until(() => expect(model().classes.map((c) => c.name)).toContain('Tax'));
  });

  it('disables Paste for an empty clipboard', async () => {
    clipboard('granted');
    await onCanvas();

    expect(disabled()).toContain('Paste');
  });

  it('adds through the command of the kind', async () => {
    await onCanvas();
    await choose('Add class');

    await until(() => expect(model().classes).toHaveLength(4));
  });

  it.each([
    ['in view mode', () => TestBed.inject(ViewMode).toggle()],
    ['for a locked document', () => diagram.store.lock()],
  ])('offers no change %s', async (_, lock) => {
    clipboard('granted', 'text');
    lock();
    await onClass('clock');
    expect(labels()).toEqual(['Copy', 'Zoom to selection', 'Copy picture']);

    await onCanvas();
    await until(() => expect(labels()).toEqual(['Select all', 'Fit', 'Copy picture']));
  });

  it('is used by keyboard, closes with Escape and returns the focus', async () => {
    const flow = element.querySelector<HTMLElement>('cx-class-canvas f-flow')!;
    flow.focus();
    await onCanvas();
    await until(() => expect(document.activeElement?.textContent?.trim()).toBe('Add class'));
    const key = (name: string, code: number) =>
      document.activeElement!.dispatchEvent(
        new KeyboardEvent('keydown', { key: name, keyCode: code, bubbles: true, cancelable: true }),
      );

    key('ArrowDown', 40);
    expect(document.activeElement?.textContent?.trim()).toBe('Add package');
    key('Escape', 27);

    await until(() => expect(entries()).toEqual([]));
    expect(document.activeElement).toBe(flow);
  });
});
