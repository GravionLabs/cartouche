import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  changeUseCaseElement,
  parseUseCaseDiagram,
  type UseCaseDiagram,
} from '@gravionlabs/cartouche-uml';
import { DocumentRegistry, type OpenDocument } from '../../documents/document-registry';
import { provideEditorKinds } from '../../documents/editor-kind';
import { Selection } from '../../documents/view-state';
import { HOST } from '../../host/host-token';
import { MemoryHost } from '../../host/memory-host';
import { Shell } from '../../shell/shell';
import { useCaseDiagramEditor } from './use-case-diagram-editor';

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
  - id: customer
    type: actor
    name: Customer
    stereotype: person
  - id: clerk
    type: actor
    name: Clerk
    stereotype: employee
  - id: shop
    type: system
    name: Shop
  - id: order
    name: Order goods
    parent: shop
  - id: pay
    name: Pay
    parent: shop
  - id: gift
    name: Wrap as gift
relations:
  - id: orders
    kind: association
    from: customer
    to: order
    label: online
  - id: helps
    kind: association
    from: order
    to: clerk
  - id: includes
    kind: include
    from: order
    to: pay
  - id: extends
    kind: extend
    from: gift
    to: order
  - id: is
    kind: generalization
    from: clerk
    to: customer
`;

describe('use case diagram inspector', () => {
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
        provideEditorKinds(useCaseDiagramEditor),
      ],
    });
    element = TestBed.createComponent(Shell).nativeElement;
    // In the page, so that fields can have the focus.
    document.body.append(element);
    await useCaseDiagramEditor.load();
    document_ = await TestBed.inject(DocumentRegistry).open(useCaseDiagramEditor, {
      model: parseUseCaseDiagram(SAMPLE),
      name: 'Shop',
    });
    await settle();
  });
  afterEach(() => element.remove());

  const model = () => document_.store.model() as UseCaseDiagram;
  const item = (id: string) => model().elements.find((e) => e.id === id)!;
  const relation = (id: string) => model().relations.find((r) => r.id === id)!;
  const select = async (id: string) => {
    document_.injector.get(Selection).set([id]);
    await settle();
  };
  const inspector = () => element.querySelector<HTMLElement>('cx-use-case-inspector')!;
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
  const swap = () =>
    [...inspector().querySelectorAll('button')].find((b) => b.textContent!.trim() === 'Swap ends');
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

  it('edits the name, stereotype, description and color of an actor', async () => {
    await select('customer');
    await oneUndoStep(() => change('name', 'Buyer'));
    await oneUndoStep(() => change('stereotype', 'anything at all'));
    await oneUndoStep(() => change('description', 'Buys.'));
    await oneUndoStep(() => click(red()));
    expect(item('customer')).toMatchObject({
      name: 'Buyer',
      stereotype: 'anything at all',
      description: 'Buys.',
      color: 'red',
    });

    await oneUndoStep(() => change('stereotype', ' '));
    expect(item('customer').stereotype).toBeUndefined();
  });

  it('offers the stereotypes of the diagram', async () => {
    await select('customer');
    const list = inspector().querySelector(`[id="${field('stereotype').getAttribute('list')}"]`)!;
    expect([...list.querySelectorAll('option')].map((o) => o.value)).toEqual([
      'employee',
      'person',
    ]);
  });

  it('keeps a name that is emptied', async () => {
    await select('customer');
    const before = model();
    await change('name', ' ');
    expect(model()).toBe(before);
    expect(field('name').value).toBe('Customer');
  });

  for (const id of ['order', 'shop']) {
    it(`edits the name, description and color of ${id}`, async () => {
      await select(id);
      expect(field('stereotype')).toBeNull();
      await oneUndoStep(() => change('name', 'Other'));
      await oneUndoStep(() => change('description', 'Text.'));
      await oneUndoStep(() => click(red()));
      expect(item(id)).toMatchObject({ name: 'Other', description: 'Text.', color: 'red' });
    });
  }

  it('lists the use cases of an actor, and the actors and uses of a use case', async () => {
    await select('customer');
    expect(lists()).toEqual({ 'Use cases': ['Order goods: online'] });
    await select('clerk');
    expect(lists()).toEqual({ 'Use cases': ['Order goods'] });
    await select('order');
    expect(lists()).toEqual({
      Actors: ['Customer: online', 'Clerk'],
      Includes: ['Pay'],
      Extends: [],
    });
    await select('gift');
    expect(lists()).toEqual({ Actors: [], Includes: [], Extends: ['Order goods'] });
    await select('shop');
    expect(lists()).toEqual({});
  });

  it('selects the relation of an entry', async () => {
    await select('order');
    await click(inspector().querySelector('[aria-label="Includes"] button')!);
    expect(document_.injector.get(Selection).ids()).toEqual(['includes']);
  });

  it('edits the ends, kind and label of a relation', async () => {
    await select('includes');
    await oneUndoStep(() => change('from', 'gift'));
    await oneUndoStep(() => change('to', 'order'));
    await oneUndoStep(() => change('kind', 'generalization'));
    await oneUndoStep(() => change('label', 'sometimes'));
    expect(relation('includes')).toEqual({
      id: 'includes',
      kind: 'generalization',
      from: 'gift',
      to: 'order',
      label: 'sometimes',
    });
    await oneUndoStep(() => change('label', ''));
    expect(relation('includes').label).toBeUndefined();
  });

  it('offers only kinds and ends that fit each other', async () => {
    await select('orders');
    expect(options('from')).toEqual(['Customer', 'Clerk']);
    expect(options('to')).toEqual(['Order goods', 'Pay', 'Wrap as gift']);
    expect(options('kind')).toEqual(['Association']);

    await select('includes');
    expect(options('from')).toEqual(['Order goods', 'Wrap as gift']);
    expect(options('to')).toEqual(['Pay', 'Wrap as gift']);
    expect(options('kind')).toEqual(['Include', 'Extend', 'Generalization']);

    await select('is');
    expect(options('from')).toEqual(['Clerk']);
    expect(options('to')).toEqual(['Customer']);
  });

  for (const id of ['includes', 'extends', 'is']) {
    it(`swaps the ends of ${id}`, async () => {
      await select(id);
      const { from, to } = relation(id);
      await oneUndoStep(() => click(swap()!));
      expect(relation(id)).toMatchObject({ from: to, to: from });
    });
  }

  it('does not swap an association, nor where a circle would close', async () => {
    await select('orders');
    expect(swap()).toBeUndefined();

    document_.store.apply(() => ({
      ...model(),
      relations: [
        ...model().relations,
        { id: 'a', kind: 'include', from: 'order', to: 'gift' },
        { id: 'b', kind: 'include', from: 'gift', to: 'pay' },
      ],
    }));
    await select('includes');
    expect(swap()!.disabled).toBe(true);
  });

  it('shows an end of a file that does not fit, and lets it be repaired', async () => {
    document_.store.apply(() => ({
      ...model(),
      relations: [{ id: 'broken', kind: 'include', from: 'customer', to: 'pay' }],
    }));
    await select('broken');
    expect(field('from').value).toBe('customer');
    expect(field('from').querySelector<HTMLOptionElement>('[value="customer"]')!.disabled).toBe(
      true,
    );
    await oneUndoStep(() => change('from', 'order'));
    expect(relation('broken').from).toBe('order');
  });

  it('keeps the focus while typing', async () => {
    for (const [id, name] of [
      ['customer', 'name'],
      ['customer', 'stereotype'],
      ['customer', 'description'],
      ['includes', 'label'],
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
        e.id === 'customer' ? { ...e, description: 'Two\nlines.\n' } : e,
      ),
    }));
    await select('customer');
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
      ['customer', 'order'].map((id) => model().elements.find((e) => e.id === id)!.color);
    const swatch = (name: string) =>
      inspector().querySelector<HTMLElement>(`cx-color-swatches [aria-label="${name}"]`)!;
    const checked = () =>
      [...inspector().querySelectorAll('cx-color-swatches [aria-checked="true"]')].map((e) =>
        e.getAttribute('aria-label'),
      );
    const label = () =>
      inspector().querySelector('cx-several-color-section .field > span')!.textContent!.trim();
    document_.store.apply((m) => changeUseCaseElement(m as never, 'customer', { color: 'blue' }));

    // A relation among them has no color and does not count.
    await selectAll('customer', 'order', 'orders');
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
