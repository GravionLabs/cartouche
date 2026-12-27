import { ApplicationRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import {
  layoutUseCaseDiagram,
  parseUseCaseDiagram,
  type UseCaseDiagram,
} from '@gravionlabs/cartouche-uml';
import { Canvas } from '../../canvas/canvas';
import { GridPreference } from '../../canvas/grid-preference';
import { DocumentRegistry, type OpenDocument } from '../../documents/document-registry';
import { provideEditorKinds } from '../../documents/editor-kind';
import { Selection } from '../../documents/view-state';
import { HOST } from '../../host/host-token';
import { MemoryHost } from '../../host/memory-host';
import { Shell } from '../../shell/shell';
import { useCaseDiagramEditor } from './use-case-diagram-editor';
import { USE_CASE_SHORTCUTS } from './use-case-shortcuts';

// jsdom has no ResizeObserver; f-flow uses it to track node sizes.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

const SAMPLE = `kind: use-case-diagram
version: 1
name: Shop
elements:
  - { id: customer, type: actor, name: Customer, stereotype: person, position: { x: 0, y: 0 } }
  - { id: shop, type: system, name: Shop }
  - id: order
    name: Order
    description: Takes purchases
    parent: shop
    position: { x: 320, y: 80 }
  - { id: pay, name: Pay, parent: shop, position: { x: 560, y: 240 } }
  - { id: help, name: Help, position: { x: 900, y: 480 } }
relations:
  - { id: orders, kind: association, from: customer, to: order, label: online }
  - { id: paying, kind: include, from: order, to: pay }
`;

describe('use case diagram editor with the keyboard', () => {
  let fixture: ComponentFixture<Shell>;
  let element: HTMLElement;
  let registry: DocumentRegistry;
  let document_: OpenDocument;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: HOST, useValue: new MemoryHost() },
        provideEditorKinds(useCaseDiagramEditor),
      ],
    });
    registry = TestBed.inject(DocumentRegistry);
    fixture = TestBed.createComponent(Shell);
    element = fixture.nativeElement;
    // The focus and the keys of the document only work in a page.
    document.body.appendChild(element);
    await settle();
    document_ = await registry.open(useCaseDiagramEditor, {
      model: parseUseCaseDiagram(SAMPLE),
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
  const model = () => document_.store.model() as UseCaseDiagram;
  const ids = () => model().elements.map((e) => e.id);
  const of = (id: string) => model().elements.find((e) => e.id === id)!;
  const selection = () => document_.injector.get(Selection);
  const select = async (...chosen: string[]) => {
    selection().set(chosen);
    await settle();
  };
  const rect = (id: string) => layoutUseCaseDiagram(model()).elements.get(id)!;
  const field = () => element.querySelector<HTMLTextAreaElement>('textarea.rename')!;
  const said = () => element.querySelector('cx-use-case-canvas [role=status]')!.textContent?.trim();
  const canvasSaid = () =>
    [...document.body.querySelectorAll(':scope > [aria-live]')].map((e) => e.textContent).join('');
  /** The field of a new state opens some frames later, after the flow has sorted it in. */
  const naming = () => vi.waitFor(() => expect(document.activeElement).toBe(field() ?? 'field'));
  const type = async (name: string, key = 'Enter') => {
    field().value = name;
    await press(key, {}, field());
  };

  it('adds a use case beside the selected element with N, named in the same undo step', async () => {
    const before = model();
    await select('pay');

    await press('n');
    await naming();

    expect(model().elements.at(-1)).toMatchObject({ name: 'Use case', parent: 'shop' });
    expect(said()).toBe('Use case added beside Pay. Type its name, then press Enter.');

    await type('Refund');

    expect(model().elements.at(-1)!.name).toBe('Refund');
    expect(document.activeElement).toBe(flow());
    document_.store.undo();
    expect(model()).toBe(before);
    expect(document_.store.canUndo()).toBe(false);
  });

  it('adds a use case outside every system beside an actor', async () => {
    await select('customer');
    await press('n');
    await naming();
    await type('Browse', 'Escape');

    expect(model().elements.at(-1)!.type).toBe('use-case');
    expect(model().elements.at(-1)!.parent).toBeUndefined();
  });

  it('adds nothing with N without one selected element or when locked', async () => {
    const before = model();
    for (const chosen of [[], ['orders'], ['pay', 'help']]) {
      await select(...chosen);
      await press('n');
    }
    await select('pay');
    const unlock = document_.store.lock();
    await press('n');
    unlock();

    expect(model()).toBe(before);
  });

  it('starts a relation with C, chosen with Enter', async () => {
    await select('help');

    await press('c');
    expect(canvasSaid()).toContain('target');
  });

  it('copies a system with its use cases and the relations between, and pastes them', async () => {
    await select('shop');

    const text = await clipboard('copy');
    expect(said()).toBe('Copied 1 system and 2 use cases');
    expect(text).toContain('kind: use-case-diagram');
    await clipboard('paste', text);

    expect(ids().slice(5)).toEqual(['shop-2', 'order-2', 'pay-2']);
    expect(of('order-2').parent).toBe('shop-2');
    expect(model().relations.at(-1)).toMatchObject({ from: 'order-2', to: 'pay-2' });
    expect(said()).toBe('Pasted 1 system and 2 use cases');
    document_.store.undo();
    expect(ids()).toEqual(['customer', 'shop', 'order', 'pay', 'help']);
  });

  it('cuts and duplicates elements', async () => {
    await select('customer');
    expect(await press('d', { ctrlKey: true })).toBe(true);
    expect(ids().at(-1)).toBe('customer-2');
    expect(said()).toBe('Duplicated 1 actor');

    await select('shop');
    const text = await clipboard('cut');
    expect(ids()).toEqual(['customer', 'help', 'customer-2']);
    expect(model().relations).toEqual([]);
    expect(said()).toBe('Cut 1 system and 2 use cases');
    await clipboard('paste', text);
    expect(of('pay').parent).toBe('shop');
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
    await select('order', 'pay');
    await menu('Align left');
    expect(rect('order').x).toBe(rect('pay').x);

    document_.store.undo();
    const before = model();
    await select('order', 'help');
    await menu('Align left');
    expect(model()).toBe(before);

    await select('customer', 'shop', 'help');
    await menu('Distribute down');
    expect(model()).not.toBe(before);
  });

  it.each([
    ['cust', 'customer'],
    ['person', 'customer'],
    ['purchases', 'order'],
    ['online', 'orders'],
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
    const moved = ['shop', 'help', 'order', 'pay'];
    const from = corners(...moved);
    const by = (x: number) => from.map(([left, top]) => [left! + x, top]);
    await select('shop', 'help');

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
    const [[x, y]] = corners('help') as [[number, number]];
    await select('help');

    await alt('ArrowDown');
    expect(corners('help')).toEqual([[x, y + step()]]);
    expect(said()).toBe('Help moved down');
    await alt('ArrowLeft');
    expect(corners('help')).toEqual([[x - step(), y + step()]]);
    await alt('ArrowUp');
    expect(corners('help')).toEqual([[x - step(), y]]);
    expect(said()).toBe('Help moved up');
  });

  it('moves nothing with Alt and an arrow without a selection or when locked', async () => {
    const before = model();
    await alt('ArrowRight');
    await select('orders');
    await alt('ArrowRight');
    await select('help');
    const unlock = document_.store.lock();
    await alt('ArrowRight');
    unlock();

    expect(model()).toBe(before);
    expect(said()).toBe('');
  });

  it('moves what lies inside a selected holder once, also when it is selected too', async () => {
    const from = corners('order', 'pay');
    await select('shop', 'order');

    await alt('ArrowDown');

    expect(corners('order', 'pay')).toEqual(from.map(([x, y]) => [x, y! + step()]));
  });

  it('lists the shortcuts of use case diagrams with the shared ones', async () => {
    await press('?');

    const names = [...element.querySelectorAll('cx-shortcuts-dialog td')].map((e) => e.textContent);
    expect(names).toEqual(
      expect.arrayContaining([
        'Select the nearest element',
        ...USE_CASE_SHORTCUTS.map((s) => s.name),
      ]),
    );
    expect(names.join()).not.toContain('class');
  });
});
