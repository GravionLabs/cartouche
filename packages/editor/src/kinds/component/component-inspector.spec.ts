import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  changeComponentElement,
  type ComponentDiagram,
  parseComponentDiagram,
} from '@gravionlabs/cartouche-uml';
import { DocumentRegistry, type OpenDocument } from '../../documents/document-registry';
import { provideEditorKinds } from '../../documents/editor-kind';
import { Selection } from '../../documents/view-state';
import { HOST } from '../../host/host-token';
import { MemoryHost } from '../../host/memory-host';
import { Shell } from '../../shell/shell';
import { componentDiagramEditor } from './component-diagram-editor';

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
    parent: shop
  - id: web
    name: Web
    stereotype: app
  - id: api
    type: interface
    name: Orders API
  - id: events
    type: interface
    name: Events
relations:
  - id: provides
    kind: provides
    from: orders
    to: api
  - id: requires
    kind: requires
    from: web
    to: api
    label: HTTP
  - id: depends
    kind: depends-on
    from: web
    to: shop
`;

describe('component diagram inspector', () => {
  let element: HTMLElement;
  let document_: OpenDocument;

  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
    await TestBed.inject(ApplicationRef).whenStable();
  };

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: HOST, useValue: new MemoryHost() },
        provideEditorKinds(componentDiagramEditor),
      ],
    });
    element = TestBed.createComponent(Shell).nativeElement;
    // In the page, so that fields can have the focus.
    document.body.append(element);
    await componentDiagramEditor.load();
    document_ = await TestBed.inject(DocumentRegistry).open(componentDiagramEditor, {
      model: parseComponentDiagram(SAMPLE),
      name: 'Shop',
    });
    await settle();
  });
  afterEach(() => element.remove());

  const model = () => document_.store.model() as ComponentDiagram;
  const item = (id: string) => model().elements.find((e) => e.id === id)!;
  const relation = (id: string) => model().relations.find((r) => r.id === id)!;
  const select = async (id: string) => {
    document_.injector.get(Selection).set([id]);
    await settle();
  };
  const inspector = () => element.querySelector<HTMLElement>('cx-component-inspector')!;
  const field = (name: string) => inspector().querySelector<HTMLInputElement>(`[name="${name}"]`)!;
  const change = async (name: string, value: string) => {
    const input = field(name);
    input.value = value;
    input.dispatchEvent(new Event('change'));
    await settle();
  };
  const click = async (target: Element) => {
    (target as HTMLElement).click();
    await settle();
  };
  const options = (name: string) =>
    [...field(name).querySelectorAll('option')].map((o) => o.textContent!.trim());
  const lists = () =>
    Object.fromEntries(
      [...inspector().querySelectorAll('cx-inspector-section')]
        .slice(1)
        .map((section) => [
          section.querySelector('button span')!.textContent!.trim(),
          [...section.querySelectorAll('li button')].map((b) => b.textContent!.trim()),
        ]),
    );
  /** Each change can be taken back on its own. */
  const oneUndoStep = async (act: () => Promise<unknown>) => {
    const before = model();
    await act();
    const after = model();
    expect(after).not.toBe(before);
    document_.store.undo();
    expect(model()).toBe(before);
    document_.store.redo();
    expect(model()).toBe(after);
    await settle();
  };
  const red = () => inspector().querySelector('cx-color-swatches [aria-label="red"]')!;

  it('edits the name, stereotype, description and color of a component', async () => {
    await select('orders');
    await oneUndoStep(() => change('name', 'Billing'));
    await oneUndoStep(() => change('stereotype', 'anything at all'));
    await oneUndoStep(() => change('description', 'Takes money.'));
    await oneUndoStep(() => click(red()));
    expect(item('orders')).toMatchObject({
      name: 'Billing',
      stereotype: 'anything at all',
      description: 'Takes money.',
      color: 'red',
    });

    await oneUndoStep(() => change('stereotype', ' '));
    expect(item('orders').stereotype).toBeUndefined();
  });

  it('offers the stereotypes of the diagram', async () => {
    await select('orders');
    const list = inspector().querySelector(`[id="${field('stereotype').getAttribute('list')}"]`)!;
    expect([...list.querySelectorAll('option')].map((o) => o.value)).toEqual(['app', 'service']);
  });

  it('keeps a name that is emptied', async () => {
    await select('orders');
    const before = model();
    await change('name', ' ');
    expect(model()).toBe(before);
    expect(field('name').value).toBe('Orders');
  });

  for (const id of ['shop', 'api']) {
    it(`edits the name, description and color of ${id}`, async () => {
      await select(id);
      expect(field('stereotype')).toBeNull();
      await oneUndoStep(() => change('name', 'Other'));
      await oneUndoStep(() => change('description', 'Text.'));
      await oneUndoStep(() => click(red()));
      expect(item(id)).toMatchObject({
        name: 'Other',
        description: 'Text.',
        color: 'red',
      });
    });
  }

  it('lists what a component provides and requires, and who does for an interface', async () => {
    await select('web');
    expect(lists()).toEqual({ Provides: [], Requires: ['Orders API: HTTP'] });
    await select('api');
    expect(lists()).toEqual({
      'Provided by': ['Orders'],
      'Required by': ['Web: HTTP'],
    });
    await select('shop');
    expect(lists()).toEqual({});
  });

  it('selects the relation of an entry', async () => {
    await select('api');
    await click(inspector().querySelector('[aria-label="Required by"] button')!);
    expect(document_.injector.get(Selection).ids()).toEqual(['requires']);
    expect(field('label').value).toBe('HTTP');
  });

  it('edits the ends, kind and label of a relation', async () => {
    await select('requires');
    await oneUndoStep(() => change('from', 'orders'));
    await oneUndoStep(() => change('to', 'events'));
    await oneUndoStep(() => change('kind', 'provides'));
    await oneUndoStep(() => change('label', 'publishes'));
    expect(relation('requires')).toEqual({
      id: 'requires',
      kind: 'provides',
      from: 'orders',
      to: 'events',
      label: 'publishes',
    });
    await oneUndoStep(() => change('label', ''));
    expect(relation('requires').label).toBeUndefined();
  });

  it('offers only kinds and ends that fit each other', async () => {
    await select('provides');
    expect(options('from')).toEqual(['Orders', 'Web']);
    expect(options('to')).toEqual(['Orders API', 'Events']);
    expect(options('kind')).toEqual(['Provides', 'Requires']);

    await select('depends');
    // Nothing depends on itself.
    expect(options('from')).toEqual(['Orders', 'Web']);
    expect(options('to')).toEqual(['Shop', 'Orders']);
    expect(options('kind')).toEqual(['Dependency']);
  });

  it('shows an end of a file that does not fit, and lets it be repaired', async () => {
    document_.store.apply(() => ({
      ...model(),
      relations: [{ id: 'broken', kind: 'provides', from: 'shop', to: 'api' }],
    }));
    await select('broken');
    expect(field('from').value).toBe('shop');
    expect(field('from').querySelector<HTMLOptionElement>('[value="shop"]')!.disabled).toBe(true);
    await oneUndoStep(() => change('from', 'web'));
    expect(relation('broken').from).toBe('web');
  });

  it('keeps the focus while typing', async () => {
    for (const [id, name] of [
      ['orders', 'name'],
      ['orders', 'stereotype'],
      ['orders', 'description'],
      ['requires', 'label'],
    ] as const) {
      await select(id);
      const input = field(name);
      input.focus();
      await change(name, `new ${name}`);
      expect(field(name)).toBe(input);
      expect(document.activeElement).toBe(input);
    }
  });

  it('leaves fields nobody typed in as they are', async () => {
    document_.store.apply(() => ({
      ...model(),
      elements: model().elements.map((e) =>
        e.id === 'orders' ? { ...e, description: 'Two\nlines.\n' } : e,
      ),
    }));
    await select('orders');
    const before = model();
    // As saving with the keyboard does.
    for (const name of ['name', 'stereotype', 'description']) {
      field(name).dispatchEvent(new Event('change'));
    }
    await settle();
    expect(model()).toBe(before);
  });

  it('colors several elements at once, shows differing colors as mixed, in one undo step', async () => {
    const selectAll = async (...ids: string[]) => {
      document_.injector.get(Selection).set(ids);
      await settle();
    };
    const colors = () =>
      ['orders', 'web'].map((id) => model().elements.find((e) => e.id === id)!.color);
    const swatch = (name: string) =>
      inspector().querySelector<HTMLElement>(`cx-color-swatches [aria-label="${name}"]`)!;
    const checked = () =>
      [...inspector().querySelectorAll('cx-color-swatches [aria-checked="true"]')].map((e) =>
        e.getAttribute('aria-label'),
      );
    const label = () =>
      inspector().querySelector('cx-several-color-section .field > span')!.textContent!.trim();
    document_.store.apply((m) => changeComponentElement(m as never, 'orders', { color: 'blue' }));

    // A relation among them has no color and does not count.
    await selectAll('orders', 'web', 'depends');
    expect(label()).toBe('Color: Mixed');
    expect(checked()).toEqual([]);

    const before = model();
    swatch('red').click();
    await settle();
    expect(colors()).toEqual(['red', 'red']);
    expect(label()).toBe('Color');
    expect(checked()).toEqual(['red']);

    // The color they have already is no further step.
    swatch('red').click();
    await settle();
    document_.store.undo();
    await settle();
    expect(model()).toBe(before);
    expect(label()).toBe('Color: Mixed');

    swatch('Default').click();
    await settle();
    expect(colors()).toEqual([undefined, undefined]);
    expect(checked()).toEqual(['Default']);
  });
});
