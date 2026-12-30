// Drawing, searching and copying a flowchart with the keyboard alone.
import { ApplicationRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { type Flowchart, layoutFlowchart, parseFlowchart } from '@gravionlabs/cartouche-flowchart';
import { Canvas } from '../../canvas/canvas';
import { GridPreference } from '../../canvas/grid-preference';
import { DocumentRegistry, type OpenDocument } from '../../documents/document-registry';
import { provideEditorKinds } from '../../documents/editor-kind';
import { Selection } from '../../documents/view-state';
import { HOST } from '../../host/host-token';
import { MemoryHost } from '../../host/memory-host';
import { Shell } from '../../shell/shell';
import { flowchartEditor } from './flowchart-editor';
import { searchableFlowchartElements } from './flowchart-search';
import { FLOWCHART_SHORTCUTS } from './flowchart-shortcuts';

// jsdom has no ResizeObserver; f-flow uses it to track node sizes.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

const SAMPLE = `kind: flowchart
version: 1
name: Order
nodes:
  - { id: ship, type: group, text: Shipping }
  - { id: pack, text: Pack, parent: ship, position: { x: 40, y: 80 } }
  - { id: start, shape: terminator, text: Order received, position: { x: 500, y: 80 } }
  - { id: stock, shape: decision, text: In stock?, position: { x: 500, y: 320 } }
lines:
  - { id: check, from: start, to: stock }
  - { id: yes, from: stock, to: pack, text: available }
`;

describe('flowchart editor with the keyboard', () => {
  let fixture: ComponentFixture<Shell>;
  let element: HTMLElement;
  let registry: DocumentRegistry;
  let document_: OpenDocument;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: HOST, useValue: new MemoryHost() },
        provideEditorKinds(flowchartEditor),
      ],
    });
    registry = TestBed.inject(DocumentRegistry);
    fixture = TestBed.createComponent(Shell);
    element = fixture.nativeElement;
    // The focus and the keys of the document only work in a page.
    document.body.appendChild(element);
    await settle();
    document_ = await registry.open(flowchartEditor, {
      model: parseFlowchart(SAMPLE),
      name: 'Order',
    });
    await settle();
    const canvas = fixture.debugElement.query(By.directive(Canvas)).componentInstance as Canvas;
    await rendered(canvas);
    await settle();
    flow().focus();
  });

  afterEach(() => element.remove());

  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
    await TestBed.inject(ApplicationRef).whenStable();
  };
  /** On a busy machine f-flow takes longer than `settle`; before that it takes no input. */
  const rendered = (canvas: Canvas) =>
    vi.waitFor(() => expect(canvas['rendered']()).toBe(true), {
      timeout: 4000,
    });
  const flow = () => element.querySelector<HTMLElement>('f-flow')!;
  const press = async (key: string, init: KeyboardEventInit = {}, on: Element = flow()) => {
    const event = new KeyboardEvent('keydown', {
      key,
      bubbles: true,
      cancelable: true,
      ...init,
    });
    on.dispatchEvent(event);
    await settle();
    return event.defaultPrevented;
  };
  /** As the browser sends it; `text` is what the clipboard holds. */
  const clipboard = async (type: 'copy' | 'cut' | 'paste', text = '') => {
    let data = text;
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', {
      value: {
        getData: () => data,
        setData: (_: string, value: string) => (data = value),
      },
    });
    document.body.dispatchEvent(event);
    await settle();
    return data;
  };
  const alt = (key: string) => press(key, { altKey: true, code: key });
  const model = () => document_.store.model() as Flowchart;
  const ids = () => model().nodes.map((n) => n.id);
  const of = (id: string) => model().nodes.find((n) => n.id === id)!;
  const selection = () => document_.injector.get(Selection);
  const select = async (...chosen: string[]) => {
    selection().set(chosen);
    await settle();
  };
  const rect = (id: string) => layoutFlowchart(model()).elements.get(id)!;
  const field = () => element.querySelector<HTMLTextAreaElement>('textarea.rename')!;
  const said = () =>
    [...element.querySelectorAll('cx-flowchart-canvas [role=status]')]
      .map((e) => e.textContent?.trim())
      .join('');
  const canvasSaid = () =>
    [...document.body.querySelectorAll(':scope > [aria-live]')].map((e) => e.textContent).join('');
  /** The field of a new node opens some frames later, after the flow has sorted it in. */
  const naming = () => vi.waitFor(() => expect(document.activeElement).toBe(field() ?? 'field'));
  const type = async (name: string, key = 'Enter') => {
    field().value = name;
    await press(key, {}, field());
  };

  const nodeElement = (label: string) => element.querySelector(`[aria-label^="${label}"]`)!;

  it('adds the next process and its line with N, named in one undo step', async () => {
    const before = model();
    await select('pack');

    await press('n');
    await naming();

    const added = model().nodes.at(-1)!;
    expect(added).toMatchObject({ text: 'Process', parent: 'ship' });
    expect(model().lines.at(-1)).toMatchObject({ from: 'pack', to: added.id });
    await type('Label');

    expect(of(added.id).text).toBe('Label');
    expect(selection().ids()).toEqual([added.id]);
    expect(document.activeElement).toBe(flow());
    document_.store.undo();
    expect(model()).toBe(before);
  });

  it('draws a line with C and Enter and takes its text with F2', async () => {
    await select('start');

    await press('c');
    expect(canvasSaid()).toContain('target');
    await press('Enter');

    expect(model().lines).toHaveLength(3);
    const added = model().lines.at(-1)!;
    expect(added.from).toBe('start');
    expect(selection().ids()).toEqual([added.id]);

    await press('F2');
    await naming();
    await type('then');
    expect(model().lines.at(-1)!.text).toBe('then');
  });

  it.each(['Enter', 'F2'])('edits the text of a selected line with %s', async (key) => {
    await select('yes');

    await press(key);
    await naming();
    expect(field().value).toBe('available');
    await type('in stock');

    expect(model().lines[1]!.text).toBe('in stock');
  });

  it('renames the selected node and group with F2', async () => {
    for (const id of ['stock', 'ship']) {
      await select(id);
      await press('F2');
      await naming();
      await type(`${id} renamed`);
      expect(of(id).text).toBe(`${id} renamed`);
    }
  });

  it('selects the first and the last element with Home and End', async () => {
    await press('Home');
    const first = selection().ids();
    await press('End');

    expect(first).toHaveLength(1);
    expect(selection().ids()).toHaveLength(1);
    expect(selection().ids()).not.toEqual(first);
  });

  it('steps to the nearest node or line with an arrow and along a line with Ctrl', async () => {
    await select('start');
    await press('ArrowDown');
    expect(selection().ids()).toEqual(['check']);
    await press('ArrowDown');
    expect(selection().ids()).toEqual(['stock']);

    await select('start');
    await press('ArrowDown', { ctrlKey: true });
    expect(selection().ids()).toEqual(['check']);
  });

  // The focus moves as the browser moves it: the groups are in its order, and Tab is left to it.
  it('leaves Tab to the browser, which reaches the groups', async () => {
    await select('pack');

    expect(await press('Tab')).toBe(false);

    expect(nodeElement('Group Shipping').getAttribute('tabindex')).toBe('0');
    expect(selection().ids()).toEqual(['pack']);
  });

  it('moves the selected node with Alt and an arrow', async () => {
    const before = model();
    const { x, y } = rect('stock');
    await select('stock');

    await alt('ArrowRight');

    expect(rect('stock')).toMatchObject({ x: x + TestBed.inject(GridPreference).gap(), y });
    document_.store.undo();
    expect(model()).toBe(before);
  });

  it('removes the selected lines and nodes with Delete and tells it', async () => {
    await select('check');
    await press('Delete');
    expect(model().lines.map((l) => l.id)).toEqual(['yes']);

    await select('stock');
    await press('Delete');
    expect(ids()).toEqual(['ship', 'pack', 'start']);
    expect(model().lines).toEqual([]);
    expect(said()).toContain('In stock? removed');
  });

  it.each([
    ['received', 'start'],
    ['stock?', 'stock'],
    ['shipping', 'ship'],
    ['available', 'yes'],
  ])('finds "%s", selects it and brings it into view', async (query, id) => {
    const canvas = fixture.debugElement.query(By.directive(Canvas)).componentInstance as Canvas;
    const reveal = vi.spyOn(canvas, 'reveal');
    element.querySelector<HTMLElement>('[data-action=find]')!.click();
    await settle();
    const input = element.querySelector<HTMLInputElement>('cx-find input')!;
    input.value = query;
    input.dispatchEvent(new Event('input'));
    await settle();
    await press('Enter', {}, input);

    expect(selection().ids()).toEqual([id]);
    // It comes with the frames after the selection, which a busy machine draws later than `settle`.
    await vi.waitFor(() => expect(reveal).toHaveBeenCalled(), { timeout: 4000 });
  });

  it('searches no line without a text or to what is not there', () => {
    const found = searchableFlowchartElements({
      ...model(),
      lines: [...model().lines, { id: 'lost', from: 'start', to: 'gone', text: 'lost' }],
    });

    expect(found.map(({ id }) => id)).toEqual(['ship', 'pack', 'start', 'stock', 'yes']);
  });

  /** Another document, as in another tab or window: all it gets is the text of the clipboard. */
  const openOther = async (text: string) => {
    document_ = await registry.open(flowchartEditor, {
      model: parseFlowchart(text),
      name: 'Other',
    });
    await settle();
    await vi.waitFor(() => {
      const canvas = fixture.debugElement.query(By.directive(Canvas)).componentInstance as Canvas;
      expect(canvas['rendered']()).toBe(true);
    });
    await settle();
    flow().focus();
  };

  it.each(['copy', 'cut'] as const)(
    'takes a group and its lines by %s to another flowchart',
    async (way) => {
      const source = document_;
      await select('ship', 'stock');
      const text = await clipboard(way);
      expect((source.store.model() as Flowchart).nodes).toHaveLength(way === 'cut' ? 1 : 4);

      await openOther('kind: flowchart\nversion: 1\nname: Other\n');
      await clipboard('paste', text);

      expect(model().nodes.map((n) => n.text)).toEqual(['Shipping', 'Pack', 'In stock?']);
      expect(model().nodes[1]!.parent).toBe(model().nodes[0]!.id);
      expect(model().lines).toMatchObject([{ text: 'available' }]);
      expect(selection().ids()).toHaveLength(4);
    },
  );

  it('tells why a flowchart of the clipboard is not pasted', async () => {
    const before = model();

    await clipboard('paste', 'kind: flowchart\nversion: 99\nname: Later\n');

    expect(model()).toBe(before);
    expect(document_.store.notice()).toMatch(/^Nothing was pasted\./);
  });

  it('duplicates the selected nodes with Mod+D', async () => {
    await select('stock');

    await press('d', { ctrlKey: true });

    expect(ids()).toHaveLength(5);
    expect(of(selection().ids()[0]!).text).toBe('In stock?');
  });

  it('lists the shortcuts of flowcharts with the shared ones', async () => {
    await press('?');

    const names = [...element.querySelectorAll('cx-shortcuts-dialog td')].map((e) => e.textContent);
    expect(names).toEqual(
      expect.arrayContaining([
        'Select the nearest element',
        ...FLOWCHART_SHORTCUTS.map((s) => s.name),
      ]),
    );
  });
});
