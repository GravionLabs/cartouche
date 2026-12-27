import { ApplicationRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { type ErDiagram, erDiagramKind, parseErDiagram } from '@gravionlabs/cartouche-er';
import { Canvas } from '../../canvas/canvas';
import { GridPreference } from '../../canvas/grid-preference';
import { DocumentRegistry, type OpenDocument } from '../../documents/document-registry';
import { provideEditorKinds } from '../../documents/editor-kind';
import { Selection } from '../../documents/view-state';
import { HOST } from '../../host/host-token';
import { MemoryHost } from '../../host/memory-host';
import { Shell } from '../../shell/shell';
import { erDiagramEditor } from './er-diagram-editor';
import { ER_SHORTCUTS } from './er-shortcuts';

// jsdom has no ResizeObserver; f-flow uses it to track node sizes.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

const SAMPLE = `kind: er-diagram
version: 1
name: Shop
entities:
  - id: customer
    name: Customer
    attributes:
      - { name: email, type: text }
    position: { x: 40, y: 40 }
  - { id: order, name: Order, position: { x: 400, y: 60 } }
  - { id: item, name: Item, description: one line of a basket, position: { x: 100, y: 500 } }
relationships:
  - id: places
    from: customer
    to: order
    label: places
    cardinality: { from: one, to: zero-or-many }
`;

describe('entity-relationship diagram editor with the keyboard', () => {
  let fixture: ComponentFixture<Shell>;
  let element: HTMLElement;
  let registry: DocumentRegistry;
  let document_: OpenDocument;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: HOST, useValue: new MemoryHost() },
        provideEditorKinds(erDiagramEditor),
      ],
    });
    registry = TestBed.inject(DocumentRegistry);
    fixture = TestBed.createComponent(Shell);
    element = fixture.nativeElement;
    // The focus and the keys of the document only work in a page.
    document.body.appendChild(element);
    await settle();
    document_ = await registry.open(erDiagramEditor, {
      model: parseErDiagram(SAMPLE),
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
  const alt = (key: string) => press(key, { altKey: true, code: key });
  const model = () => document_.store.model() as ErDiagram;
  const ids = () => model().entities.map((e) => e.id);
  const selection = () => document_.injector.get(Selection);
  const select = async (...chosen: string[]) => {
    selection().set(chosen);
    await settle();
  };
  const rect = (id: string) => erDiagramKind.layout(model()).elements.get(id)!;
  const field = () => element.querySelector<HTMLInputElement>('input.rename')!;
  const said = () => element.querySelector('cx-er-canvas [role=status]')!.textContent?.trim();
  const canvasSaid = () =>
    [...document.body.querySelectorAll(':scope > [aria-live]')].map((e) => e.textContent).join('');
  /** The field of a new entity opens some frames later, after the flow has sorted it in. */
  const naming = () => vi.waitFor(() => expect(document.activeElement).toBe(field() ?? 'field'));
  const type = async (name: string, key = 'Enter') => {
    field().value = name;
    await press(key, {}, field());
  };

  it('adds an entity beside the selected one with N, named in the same undo step', async () => {
    const before = model();
    await select('customer');

    await press('n');
    await naming();

    const added = model().entities.at(-1)!;
    expect(added.name).toBe('Entity');
    expect(rect(added.id).y).toBe(rect('customer').y);
    // To the right, in the free room before Order.
    expect(rect(added.id).x).toBeGreaterThanOrEqual(rect('customer').x + rect('customer').width);
    expect(rect(added.id).x + rect(added.id).width).toBeLessThanOrEqual(rect('order').x);
    expect(said()).toBe('Entity added beside Customer. Type its name, then press Enter.');

    await type('Invoice');

    expect(model().entities.at(-1)!.name).toBe('Invoice');
    expect(said()).toBe('Named Invoice');
    expect(document.activeElement).toBe(flow());
    expect(selection().ids()).toEqual([added.id]);
    document_.store.undo();
    expect(model()).toBe(before);
    expect(document_.store.canUndo()).toBe(false);
  });

  it('keeps the first name after Escape, and renames in a step of its own later', async () => {
    await select('item');
    await press('n');
    await naming();
    await type('Stock', 'Escape');

    expect(model().entities.at(-1)!.name).toBe('Entity');
    expect(said()).toBe('Name kept: Entity');
    await press('F2');
    await type('Stock');
    document_.store.undo();
    expect(model().entities.at(-1)!.name).toBe('Entity');
  });

  it('adds nothing with N without one selected entity, in a field or when locked', async () => {
    const before = model();
    for (const chosen of [[], ['places'], ['customer', 'order']]) {
      await select(...chosen);
      await press('n');
    }
    await select('customer');
    await press('F2');
    await press('n', {}, field());
    await press('Escape', {}, field());
    const unlock = document_.store.lock();
    await press('n');
    unlock();

    expect(model()).toBe(before);
  });

  it('relates two entities with C and Enter, and announces it', async () => {
    await select('order');

    await press('c');
    expect(canvasSaid()).toContain('target');
    await press('Enter');
    expect(element.querySelector('cx-cardinality-choice dialog[open]')).not.toBeNull();
    await press('Escape', {}, element.querySelector('cx-cardinality-choice select')!);
    expect(said()).toBe('No relationship added');
    expect(model().relationships).toHaveLength(1);
  });

  it('copies entities with their relationships, and pastes them under new ids', async () => {
    await select('customer', 'order');

    const text = await clipboard('copy');
    expect(said()).toBe('Copied 2 entities');
    expect(text).toContain('kind: er-diagram');
    await clipboard('paste', text);

    expect(ids()).toEqual(['customer', 'order', 'item', 'customer-2', 'order-2']);
    expect(model().relationships.at(-1)).toMatchObject({ from: 'customer-2', to: 'order-2' });
    expect(selection().ids()).toEqual(['customer-2', 'order-2', 'customer-order']);
    expect(said()).toBe('Pasted 2 entities');
  });

  it('cuts and duplicates entities', async () => {
    await select('item');
    expect(await press('d', { ctrlKey: true })).toBe(true);
    expect(ids()).toEqual(['customer', 'order', 'item', 'item-2']);
    expect(said()).toBe('Duplicated 1 entity');

    await select('customer');
    const text = await clipboard('cut');
    expect(ids()).toEqual(['order', 'item', 'item-2']);
    expect(model().relationships).toEqual([]);
    expect(said()).toBe('Cut 1 entity');
    await clipboard('paste', text);
    expect(model().entities.map((e) => e.name)).toContain('Customer');
  });

  it('says why a diagram of another kind is not pasted', async () => {
    const before = model();

    await clipboard('paste', 'kind: class-diagram\nversion: 1\nname: Other\n');

    expect(model()).toBe(before);
    expect(document_.store.notice()).toContain('Nothing was pasted.');
  });

  it('aligns and distributes the selected entities from the layout menu', async () => {
    const menu = async (item: string) => {
      element.querySelector<HTMLElement>('[data-action=layout]')!.click();
      await settle();
      [...element.querySelectorAll<HTMLElement>('cx-layout-menu [role^=menuitem]')]
        .find((e) => e.textContent!.trim() === item)!
        .click();
      await settle();
    };
    await select('customer', 'order', 'item');

    await menu('Align left');
    expect(new Set(ids().map((id) => rect(id).x))).toEqual(new Set([40]));

    document_.store.undo();
    await menu('Distribute across');
    expect(rect('item').x).toBeGreaterThan(rect('customer').x);
    expect(rect('item').x).toBeLessThan(rect('order').x);
  });

  it.each([
    ['cust', 'customer'],
    ['email', 'customer'],
    ['places', 'places'],
    ['text', 'customer'],
    ['basket', 'item'],
  ])('finds "%s"', async (query, id) => {
    element.querySelector<HTMLElement>('[data-action=find]')!.click();
    await settle();
    const input = element.querySelector<HTMLInputElement>('cx-find input')!;
    input.value = query;
    input.dispatchEvent(new Event('input'));
    await settle();
    await press('Enter', {}, input);

    expect(selection().ids()).toEqual([id]);
  });

  const step = () => TestBed.inject(GridPreference).gap();
  const corners = (...chosen: string[]) => chosen.map((id) => [rect(id).x, rect(id).y]);

  it('moves the selected entities with Alt and an arrow, each press its own step of undo', async () => {
    const before = model();
    const moved = ['customer', 'item'];
    const from = corners(...moved);
    const by = (x: number) => from.map(([left, top]) => [left! + x, top]);
    await select('customer', 'item');

    await alt('ArrowRight');
    const once = model();
    expect(corners(...moved)).toEqual(by(step()));
    expect(said()).toBe('2 entities moved right');

    await alt('ArrowRight');
    expect(corners(...moved)).toEqual(by(2 * step()));

    document_.store.undo();
    expect(model()).toBe(once);
    document_.store.undo();
    expect(model()).toBe(before);
  });

  it('moves one of the entities up, down and left, and names it', async () => {
    const [[x, y]] = corners('item') as [[number, number]];
    await select('item');

    await alt('ArrowDown');
    expect(corners('item')).toEqual([[x, y + step()]]);
    expect(said()).toBe('Item moved down');
    await alt('ArrowLeft');
    expect(corners('item')).toEqual([[x - step(), y + step()]]);
    await alt('ArrowUp');
    expect(corners('item')).toEqual([[x - step(), y]]);
    expect(said()).toBe('Item moved up');
  });

  it('moves nothing with Alt and an arrow without a selection or when locked', async () => {
    const before = model();
    await alt('ArrowRight');
    await select('places');
    await alt('ArrowRight');
    await select('item');
    const unlock = document_.store.lock();
    await alt('ArrowRight');
    unlock();

    expect(model()).toBe(before);
    expect(said()).toBe('');
  });

  it('lists the shortcuts of entity-relationship diagrams with the shared ones', async () => {
    await press('?');

    const names = [...element.querySelectorAll('cx-shortcuts-dialog td')].map((e) => e.textContent);
    expect(names).toEqual(
      expect.arrayContaining(['Select the nearest element', ...ER_SHORTCUTS.map((s) => s.name)]),
    );
    expect(names.join()).not.toContain('class');
  });
});
