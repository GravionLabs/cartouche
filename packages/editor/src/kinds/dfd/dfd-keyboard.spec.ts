import { ApplicationRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { type DataFlowDiagram, parseDataFlowDiagram } from '@gravionlabs/cartouche-dfd';
import { Canvas } from '../../canvas/canvas';
import { DocumentRegistry, type OpenDocument } from '../../documents/document-registry';
import { provideEditorKinds } from '../../documents/editor-kind';
import { Selection } from '../../documents/view-state';
import { HOST } from '../../host/host-token';
import { MemoryHost } from '../../host/memory-host';
import { Shell } from '../../shell/shell';
import { dataFlowDiagramEditor } from './dfd-diagram-editor';
import { DFD_SHORTCUTS } from './dfd-shortcuts';

// jsdom has no ResizeObserver; f-flow uses it to track node sizes.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

const SAMPLE = `kind: data-flow-diagram
version: 1
name: Shop
elements:
  - { id: customer, type: external, name: Customer, position: { x: 0, y: 0 } }
  - { id: cloud, type: boundary, name: Cloud }
  - { id: web, name: Web, description: Checks the order., parent: cloud, position: { x: 500, y: 0 } }
  - { id: orders, type: store, name: Orders, parent: cloud, position: { x: 900, y: 0 } }
flows:
  - { id: order, from: customer, to: web, text: basket, protocol: HTTPS }
  - { id: save, from: web, to: orders }
`;

describe('data flow diagram editor with the keyboard', () => {
  let fixture: ComponentFixture<Shell>;
  let element: HTMLElement;
  let registry: DocumentRegistry;
  let document_: OpenDocument;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: HOST, useValue: new MemoryHost() },
        provideEditorKinds(dataFlowDiagramEditor),
      ],
    });
    registry = TestBed.inject(DocumentRegistry);
    fixture = TestBed.createComponent(Shell);
    element = fixture.nativeElement;
    // The focus and the keys of the document only work in a page.
    document.body.appendChild(element);
    await settle();
    document_ = await registry.open(dataFlowDiagramEditor, {
      model: parseDataFlowDiagram(SAMPLE),
      name: 'Shop',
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
    vi.waitFor(() => expect(canvas['rendered']()).toBe(true), { timeout: 4000 });
  const flow = () => element.querySelector<HTMLElement>('f-flow')!;
  const press = async (key: string, init: KeyboardEventInit = {}, on: Element = flow()) => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
    on.dispatchEvent(event);
    await settle();
    return event.defaultPrevented;
  };
  /** As the browser sends it; `text` is what the clipboard holds. */
  const clipboard = async (type: 'copy' | 'cut' | 'paste', text = '') => {
    let data = text;
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', {
      value: { getData: () => data, setData: (_: string, value: string) => (data = value) },
    });
    document.body.dispatchEvent(event);
    await settle();
    return data;
  };
  const model = () => document_.store.model() as DataFlowDiagram;
  const selection = () => document_.injector.get(Selection);
  const select = async (...chosen: string[]) => {
    selection().set(chosen);
    await settle();
  };
  const field = () => element.querySelector<HTMLTextAreaElement>('textarea.rename')!;
  const said = () => element.querySelector('cx-dfd-canvas [role=status]')!.textContent?.trim();
  const canvasSaid = () =>
    [...document.body.querySelectorAll(':scope > [aria-live]')].map((e) => e.textContent).join('');
  /** The field of a new state opens some frames later, after the flow has sorted it in. */
  const naming = () => vi.waitFor(() => expect(document.activeElement).toBe(field() ?? 'field'));
  const type = async (name: string, key = 'Enter') => {
    field().value = name;
    await press(key, {}, field());
  };

  const flows = () => model().flows;
  const elements = () => model().elements;

  it('adds the next process with its flow with N, then takes its name and text', async () => {
    const before = model();
    await select('web');

    await press('n');
    await naming();

    const added = elements().at(-1)!;
    expect(added).toMatchObject({ type: 'process', parent: 'cloud' });
    expect(flows().at(-1)).toMatchObject({ from: 'web', to: added.id });
    expect(said()).toBe('Process added after Web. Type its name, then press Enter.');

    await type('Pay');
    await naming();
    expect(said()).toBe('Named Pay. Type the text of the flow, then press Enter.');
    await type('total');

    expect(flows().at(-1)!.text).toBe('total');
    document_.store.undo();
    document_.store.undo();
    document_.store.undo();
    expect(model()).toBe(before);
  });

  it('takes back the element and its flow with Escape in the name after N', async () => {
    const before = model();
    await select('orders');

    await press('n');
    await naming();
    await type('x', 'Escape');

    expect(model()).toEqual(before);
    expect(said()).toBe('Nothing added');
  });

  it('asks with Shift+N which element comes next, and adds it with its flow', async () => {
    await select('web');

    await press('N', { shiftKey: true });
    const item = await vi.waitFor(() => {
      const found = [...document.querySelectorAll<HTMLElement>('[role=menuitem]')].find(
        (e) => e.textContent?.trim() === 'Data store',
      );
      expect(found).toBeDefined();
      return found!;
    });
    item.click();
    await naming();

    const added = elements().at(-1)!;
    expect(added.type).toBe('store');
    expect(flows().at(-1)).toMatchObject({ from: 'web', to: added.id });
    expect(said()).toBe('Data store added after Web. Type its name, then press Enter.');
  });

  it('adds another boundary with N beside a boundary, which nothing follows', async () => {
    await select('cloud');

    await press('n');
    await naming();

    expect(elements().at(-1)).toMatchObject({ type: 'boundary' });
    expect(flows()).toHaveLength(2);
    expect(said()).toBe('Trust boundary added beside Cloud. Type its name, then press Enter.');
  });

  it('adds nothing with N without one selected element or when locked', async () => {
    const before = model();
    for (const chosen of [[], ['order'], ['web', 'orders']]) {
      await select(...chosen);
      await press('n');
    }
    await select('web');
    const unlock = document_.store.lock();
    await press('n');
    unlock();

    expect(model()).toBe(before);
  });

  it('adds a first process with N in an empty diagram and says so', async () => {
    await select(...elements().map((e) => e.id));
    await press('Delete');
    expect(elements()).toEqual([]);
    element.querySelector<HTMLElement>('cx-dfd-canvas f-flow')!.focus();

    await press('n');

    expect(elements()).toMatchObject([{ type: 'process' }]);
    expect(said()).toBe('Process added');
  });

  it('draws a flow with C and Enter, and tells the boundaries it crosses', async () => {
    await select('orders');

    await press('c');
    expect(canvasSaid()).toContain('target');
    await press('Enter');

    const added = flows().at(-1)!;
    expect(added.from).toBe('orders');
    const crossing = added.to === 'customer' ? ' across the trust boundary Cloud' : '';
    expect(said()).toMatch(
      new RegExp(
        `^Flow from Orders to .+?${crossing} added\\. Type its text, then press Enter\\.$`,
      ),
    );
  });

  it('labels a flow with the trust boundary it crosses', () => {
    const labels = [...element.querySelectorAll('.f-connection')].map((e) =>
      e.getAttribute('aria-label'),
    );

    expect(labels).toContain(
      'Flow from Customer to Web across the trust boundary Cloud, basket, HTTPS',
    );
    expect(labels).toContain('Flow from Web to Orders');
  });

  it('copies elements with the flows between them, and pastes them', async () => {
    await select('web', 'orders');

    const text = await clipboard('copy');
    expect(said()).toBe('Copied 1 process and 1 data store');
    await clipboard('paste', text);

    expect(elements()).toHaveLength(6);
    const [web, orders] = selection().ids();
    expect(flows()).toHaveLength(3);
    expect(flows().at(-1)).toMatchObject({ from: web, to: orders });
  });

  it('cuts a boundary with what is inside, and pastes it with the flows between', async () => {
    await select('cloud');

    const text = await clipboard('cut');
    expect(elements()).toHaveLength(1);
    expect(flows()).toEqual([]);
    await clipboard('paste', text);

    expect(elements()).toHaveLength(4);
    expect(flows()).toHaveLength(1);
  });

  it('duplicates with Mod+D, keeping the flows between the copied elements', async () => {
    await select('customer', 'web');

    await press('d', { ctrlKey: true });

    expect(elements()).toHaveLength(6);
    const [customer, web] = selection().ids();
    expect(flows()).toHaveLength(3);
    expect(flows().at(-1)).toMatchObject({ from: customer, to: web, protocol: 'HTTPS' });
  });

  it.each([
    ['customer', 'customer'],
    ['checks', 'web'],
    ['basket', 'order'],
    ['https', 'order'],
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
    await vi.waitFor(() => expect(reveal).toHaveBeenCalled(), { timeout: 4000 });
  });

  it('lists the shortcuts of data flow diagrams with the shared ones', async () => {
    await press('?');

    const names = [...element.querySelectorAll('cx-shortcuts-dialog td')].map((e) => e.textContent);
    expect(names).toEqual(
      expect.arrayContaining(['Select the nearest element', ...DFD_SHORTCUTS.map((s) => s.name)]),
    );
  });
});
