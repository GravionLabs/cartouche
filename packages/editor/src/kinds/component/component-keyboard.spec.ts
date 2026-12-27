import { ApplicationRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import {
  type ComponentDiagram,
  layoutComponentDiagram,
  parseComponentDiagram,
} from '@gravionlabs/cartouche-uml';
import { Canvas } from '../../canvas/canvas';
import { GridPreference } from '../../canvas/grid-preference';
import { DocumentRegistry, type OpenDocument } from '../../documents/document-registry';
import { provideEditorKinds } from '../../documents/editor-kind';
import { Selection } from '../../documents/view-state';
import { HOST } from '../../host/host-token';
import { MemoryHost } from '../../host/memory-host';
import { Shell } from '../../shell/shell';
import { componentDiagramEditor } from './component-diagram-editor';
import { COMPONENT_SHORTCUTS } from './component-shortcuts';

// jsdom has no ResizeObserver; f-flow uses it to track node sizes.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

const SAMPLE = `kind: component-diagram
version: 1
name: Shop
elements:
  - id: shop
    type: package
    name: Shop
  - id: orders
    name: Orders
    stereotype: service
    description: Takes purchases
    parent: shop
    position: { x: 40, y: 120 }
  - id: cart
    name: Cart
    parent: shop
    position: { x: 360, y: 120 }
  - { id: web, name: Web, position: { x: 800, y: 120 } }
  - { id: api, type: interface, name: Api, position: { x: 800, y: 400 } }
relations:
  - { id: offers, kind: provides, from: orders, to: api, label: REST }
  - { id: reads, kind: depends-on, from: orders, to: cart }
`;

describe('component diagram editor with the keyboard', () => {
  let fixture: ComponentFixture<Shell>;
  let element: HTMLElement;
  let registry: DocumentRegistry;
  let document_: OpenDocument;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: HOST, useValue: new MemoryHost() },
        provideEditorKinds(componentDiagramEditor),
      ],
    });
    registry = TestBed.inject(DocumentRegistry);
    fixture = TestBed.createComponent(Shell);
    element = fixture.nativeElement;
    // The focus and the keys of the document only work in a page.
    document.body.appendChild(element);
    await settle();
    document_ = await registry.open(componentDiagramEditor, {
      model: parseComponentDiagram(SAMPLE),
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
  const model = () => document_.store.model() as ComponentDiagram;
  const ids = () => model().elements.map((e) => e.id);
  const of = (id: string) => model().elements.find((e) => e.id === id)!;
  const selection = () => document_.injector.get(Selection);
  const select = async (...chosen: string[]) => {
    selection().set(chosen);
    await settle();
  };
  const rect = (id: string) => layoutComponentDiagram(model()).elements.get(id)!;
  const field = () => element.querySelector<HTMLTextAreaElement>('textarea.rename')!;
  const said = () =>
    element.querySelector('cx-component-canvas [role=status]')!.textContent?.trim();
  const canvasSaid = () =>
    [...document.body.querySelectorAll(':scope > [aria-live]')].map((e) => e.textContent).join('');
  /** The field of a new state opens some frames later, after the flow has sorted it in. */
  const naming = () => vi.waitFor(() => expect(document.activeElement).toBe(field() ?? 'field'));
  const type = async (name: string, key = 'Enter') => {
    field().value = name;
    await press(key, {}, field());
  };

  it('adds a component beside the selected element with N, named in the same undo step', async () => {
    const before = model();
    await select('web');

    await press('n');
    await naming();

    const added = model().elements.at(-1)!;
    expect(added).toMatchObject({ type: 'component', name: 'Component' });
    expect(added.parent).toBeUndefined();
    expect(said()).toBe('Component added beside Web. Type its name, then press Enter.');

    await type('Shipping');

    expect(model().elements.at(-1)!.name).toBe('Shipping');
    expect(said()).toBe('Named Shipping');
    expect(document.activeElement).toBe(flow());
    expect(selection().ids()).toEqual([added.id]);
    document_.store.undo();
    expect(model()).toBe(before);
    expect(document_.store.canUndo()).toBe(false);
  });

  it('adds beside an element in a package into the same one', async () => {
    await select('cart');
    await press('n');
    await naming();
    await type('Stock', 'Escape');

    expect(model().elements.at(-1)).toMatchObject({ name: 'Component', parent: 'shop' });
    expect(said()).toBe('Name kept: Component');
  });

  it('adds nothing with N without one selected element or when locked', async () => {
    const before = model();
    for (const chosen of [[], ['offers'], ['web', 'cart']]) {
      await select(...chosen);
      await press('n');
    }
    await select('web');
    const unlock = document_.store.lock();
    await press('n');
    unlock();

    expect(model()).toBe(before);
  });

  it('draws a relation with C and Enter, and announces it', async () => {
    await select('web');

    await press('c');
    expect(canvasSaid()).toContain('target');
    await press('Enter');

    expect(model().relations).toHaveLength(3);
    const added = model().relations.at(-1)!;
    expect(added).toMatchObject({ kind: 'depends-on', from: 'web' });
    expect(selection().ids()).toEqual([added.id]);
    expect(said()).toMatch(/^Dependency from Web to .+ added$/);
  });

  it('copies a package with what is inside and the relations between, and pastes them', async () => {
    await select('shop');

    const text = await clipboard('copy');
    expect(said()).toBe('Copied 1 package and 2 components');
    expect(text).toContain('kind: component-diagram');
    await clipboard('paste', text);

    expect(ids()).toEqual(['shop', 'orders', 'cart', 'web', 'api', 'shop-2', 'orders-2', 'cart-2']);
    expect(of('orders-2').parent).toBe('shop-2');
    expect(model().relations.at(-1)).toMatchObject({ from: 'orders-2', to: 'cart-2' });
    expect(selection().ids()).toEqual(['shop-2', 'orders-2', 'cart-2', 'orders-cart']);
    expect(said()).toBe('Pasted 1 package and 2 components');
    document_.store.undo();
    expect(ids()).toEqual(['shop', 'orders', 'cart', 'web', 'api']);
  });

  it('cuts and duplicates elements', async () => {
    await select('api');
    expect(await press('d', { ctrlKey: true })).toBe(true);
    expect(ids().at(-1)).toBe('api-2');
    expect(said()).toBe('Duplicated 1 interface');

    await select('shop');
    const text = await clipboard('cut');
    expect(ids()).toEqual(['web', 'api', 'api-2']);
    expect(model().relations).toEqual([]);
    expect(said()).toBe('Cut 1 package and 2 components');
    await clipboard('paste', text);
    expect(ids()).toEqual(['web', 'api', 'api-2', 'shop', 'orders', 'cart']);
    expect(of('cart').parent).toBe('shop');
    expect(model().relations).toHaveLength(1);
  });

  it('says why a diagram of another kind is not pasted', async () => {
    const before = model();

    await clipboard('paste', 'kind: class-diagram\nversion: 1\nname: Other\n');

    expect(model()).toBe(before);
    expect(document_.store.notice()).toContain('Nothing was pasted.');
  });

  it('aligns and distributes elements of the same parent only', async () => {
    const menu = async (item: string) => {
      // An item that is disabled leaves the menu open.
      if (!element.querySelector('cx-layout-menu [role^=menuitem]')) {
        element.querySelector<HTMLElement>('[data-action=layout]')!.click();
      }
      await settle();
      const found = [
        ...element.querySelectorAll<HTMLElement>('cx-layout-menu [role^=menuitem]'),
      ].find((e) => e.textContent!.trim() === item)!;
      found.click();
      await settle();
    };
    await select('orders', 'cart');
    await menu('Align left');
    expect(rect('orders').x).toBe(rect('cart').x);

    document_.store.undo();
    const before = model();
    await select('orders', 'web');
    await menu('Align left');
    expect(model()).toBe(before);

    await select('shop', 'web', 'api');
    await menu('Distribute down');
    expect(model()).not.toBe(before);
  });

  it.each([
    ['ord', 'orders'],
    ['service', 'orders'],
    ['purchases', 'orders'],
    ['rest', 'offers'],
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

  it('moves the selected elements with Alt and an arrow, each press its own step of undo', async () => {
    const before = model();
    const moved = ['shop', 'web', 'orders', 'cart'];
    const from = corners(...moved);
    const by = (x: number) => from.map(([left, top]) => [left! + x, top]);
    await select('shop', 'web');

    await alt('ArrowRight');
    const once = model();
    expect(corners(...moved)).toEqual(by(step()));
    expect(said()).toBe('2 elements moved right');

    await alt('ArrowRight');
    expect(corners(...moved)).toEqual(by(2 * step()));

    document_.store.undo();
    expect(model()).toBe(once);
    document_.store.undo();
    expect(model()).toBe(before);
  });

  it('moves one of the elements up, down and left, and names it', async () => {
    const [[x, y]] = corners('web') as [[number, number]];
    await select('web');

    await alt('ArrowDown');
    expect(corners('web')).toEqual([[x, y + step()]]);
    expect(said()).toBe('Web moved down');
    await alt('ArrowLeft');
    expect(corners('web')).toEqual([[x - step(), y + step()]]);
    await alt('ArrowUp');
    expect(corners('web')).toEqual([[x - step(), y]]);
    expect(said()).toBe('Web moved up');
  });

  it('moves nothing with Alt and an arrow without a selection or when locked', async () => {
    const before = model();
    await alt('ArrowRight');
    await select('offers');
    await alt('ArrowRight');
    await select('web');
    const unlock = document_.store.lock();
    await alt('ArrowRight');
    unlock();

    expect(model()).toBe(before);
    expect(said()).toBe('');
  });

  it('moves what lies inside a selected holder once, also when it is selected too', async () => {
    const from = corners('orders', 'cart');
    await select('shop', 'orders');

    await alt('ArrowDown');

    expect(corners('orders', 'cart')).toEqual(from.map(([x, y]) => [x, y! + step()]));
  });

  it('lists the shortcuts of component diagrams with the shared ones', async () => {
    await press('?');

    const names = [...element.querySelectorAll('cx-shortcuts-dialog td')].map((e) => e.textContent);
    expect(names).toEqual(
      expect.arrayContaining([
        'Select the nearest element',
        ...COMPONENT_SHORTCUTS.map((s) => s.name),
      ]),
    );
    expect(names.join()).not.toContain('class');
  });
});
