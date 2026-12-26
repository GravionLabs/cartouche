import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { changeEntity, type ErDiagram, parseErDiagram } from '@gravionlabs/cartouche-er';
import { DocumentRegistry, type OpenDocument } from '../../documents/document-registry';
import { provideEditorKinds } from '../../documents/editor-kind';
import { Selection } from '../../documents/view-state';
import { HOST } from '../../host/host-token';
import { MemoryHost } from '../../host/memory-host';
import { Shell } from '../../shell/shell';
import { erDiagramEditor } from './er-diagram-editor';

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
      - { name: id, type: uuid, key: true }
      - { name: email, type: text }
  - id: order
    name: Order
relationships:
  - id: places
    from: customer
    to: order
    cardinality: { from: one, to: zero-or-many }
`;

describe('entity-relationship inspector', () => {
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
        provideEditorKinds(erDiagramEditor),
      ],
    });
    element = TestBed.createComponent(Shell).nativeElement;
    // In the page, so that fields can have the focus.
    document.body.append(element);
    document_ = await TestBed.inject(DocumentRegistry).open(erDiagramEditor, {
      model: parseErDiagram(SAMPLE),
      name: 'Shop',
    });
    await settle();
  });
  afterEach(() => element.remove());

  const model = () => document_.store.model() as ErDiagram;
  const customer = () => model().entities[0]!;
  const names = () => customer().attributes.map((a) => a.name);
  const select = async (...ids: string[]) => {
    document_.injector.get(Selection).set(ids);
    await settle();
  };
  const inspector = () => element.querySelector<HTMLElement>('cx-er-inspector')!;
  const fields = (name: string) => [
    ...inspector().querySelectorAll<HTMLInputElement>(`[name="${name}"]`),
  ];
  const field = (name: string, index = 0) => fields(name)[index]!;
  const change = async (name: string, value: string, index = 0) => {
    const input = field(name, index);
    input.value = value;
    input.dispatchEvent(new Event('change'));
    await settle();
  };
  const click = async (selector: string) => {
    inspector().querySelector<HTMLElement>(selector)!.click();
    await settle();
  };
  const add = async (line: string) => {
    field('new-attribute').value = line;
    field('new-attribute').dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
    );
    await settle();
  };
  const errors = () =>
    [...inspector().querySelectorAll('.error')].map((error) => error.textContent!.trim());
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

  it('edits the name, description and color of an entity', async () => {
    await select('customer');
    await oneUndoStep(() => change('name', 'Client'));
    await oneUndoStep(() => change('description', 'Who buys.'));
    await oneUndoStep(() => click('cx-color-swatches [aria-label="red"]'));
    expect(customer()).toMatchObject({ name: 'Client', description: 'Who buys.', color: 'red' });

    await change('name', '  ');
    expect(field('name').value).toBe('Client');
    await click('cx-color-swatches [aria-label="Default"]');
    expect(customer().color).toBeUndefined();
  });

  it('changes the name, type and flags of an attribute, one undo step each', async () => {
    await select('customer');
    await oneUndoStep(() => change('attribute-name', 'mail', 1));
    await oneUndoStep(() => change('attribute-type', 'citext', 1));
    for (const flag of ['key', 'foreign', 'unique', 'optional']) {
      await oneUndoStep(async () => {
        field(flag, 1).click();
        await settle();
      });
    }
    expect(customer().attributes[1]).toEqual({
      name: 'mail',
      type: 'citext',
      key: true,
      foreign: true,
      unique: true,
      optional: true,
    });

    field('optional', 1).click();
    await change('attribute-type', '', 1);
    expect(customer().attributes[1]).toMatchObject({ type: '' });
    expect(customer().attributes[1]!.optional).toBeUndefined();
    await change('attribute-name', '', 1);
    expect(field('attribute-name', 1).value).toBe('mail');
  });

  it('keeps the focus and the place in the list when an attribute is renamed', async () => {
    await select('customer');
    const name = field('attribute-name', 0);
    name.focus();
    await change('attribute-name', 'customer_id', 0);

    expect(field('attribute-name', 0)).toBe(name);
    expect(document.activeElement).toBe(name);
    expect(names()).toEqual(['customer_id', 'email']);
  });

  it('reorders and deletes attributes, one undo step each', async () => {
    await select('customer');
    await oneUndoStep(() => click('[aria-label="Move id down"]'));
    expect(names()).toEqual(['email', 'id']);
    await oneUndoStep(() => click('[aria-label="Move id up"]'));
    expect(names()).toEqual(['id', 'email']);
    await oneUndoStep(() => click('[aria-label="Remove id"]'));
    expect(names()).toEqual(['email']);
  });

  it('adds an attribute from a line and explains a mistake at the field', async () => {
    await select('customer');
    await oneUndoStep(() => add('phone: text unique optional'));
    expect(customer().attributes.at(-1)).toEqual({
      name: 'phone',
      type: 'text',
      unique: true,
      optional: true,
    });
    expect(field('new-attribute').value).toBe('');

    const before = model();
    await add('age: int optinal');
    expect(model()).toBe(before);
    expect(field('new-attribute').value).toBe('age: int optinal');
    expect(field('new-attribute').getAttribute('aria-invalid')).toBe('true');
    expect(errors()[0]).toContain('"optinal" is not');

    field('new-attribute').dispatchEvent(new Event('input'));
    await settle();
    expect(errors()).toEqual([]);

    await add('age:');
    await select('order');
    expect(errors()).toEqual([]);
  });

  it('scrolls to the mistake, and to the field after an attribute is added', async () => {
    const shown: Element[] = [];
    // jsdom has none of its own.
    Element.prototype.scrollIntoView = function (this: Element) {
      shown.push(this);
    };
    try {
      await select('customer');
      await add('age:');
      expect(shown.at(-1)).toBe(inspector().querySelector('.error'));
      await add('age: int');
      expect(shown.at(-1)).toBe(field('new-attribute'));
    } finally {
      delete (Element.prototype as Partial<Element>).scrollIntoView;
    }
  });

  it('edits a relationship, one undo step each', async () => {
    await select('places');
    const signs = () =>
      [...inspector().querySelectorAll('.sign')].map((s) => s.getAttribute('data-sign'));
    expect(signs()).toEqual(['one', 'zero-or-many']);
    expect(
      [...field('cardinality-from').querySelectorAll('option')].map((o) => o.textContent!.trim()),
    ).toEqual(['exactly one', 'zero or one', 'one or many', 'zero or many']);

    await oneUndoStep(() => change('cardinality-from', 'zero-or-one'));
    await oneUndoStep(() => change('cardinality-to', 'many'));
    expect(signs()).toEqual(['zero-or-one', 'many']);
    await oneUndoStep(async () => {
      field('identifying').click();
      await settle();
    });
    await oneUndoStep(() => change('label', 'places'));
    await oneUndoStep(() => change('from', 'order'));
    await oneUndoStep(() => change('to', 'customer'));

    expect(model().relationships[0]).toEqual({
      id: 'places',
      from: 'order',
      to: 'customer',
      label: 'places',
      identifying: true,
      cardinality: { from: 'zero-or-one', to: 'many' },
    });
  });

  it('colors several entities at once, shows differing colors as mixed, in one undo step', async () => {
    const selectAll = async (...ids: string[]) => {
      document_.injector.get(Selection).set(ids);
      await settle();
    };
    const colors = () =>
      ['customer', 'order'].map((id) => model().entities.find((e) => e.id === id)!.color);
    const swatch = (name: string) =>
      inspector().querySelector<HTMLElement>(`cx-color-swatches [aria-label="${name}"]`)!;
    const checked = () =>
      [...inspector().querySelectorAll('cx-color-swatches [aria-checked="true"]')].map((e) =>
        e.getAttribute('aria-label'),
      );
    const label = () =>
      inspector().querySelector('cx-several-color-section .field > span')!.textContent!.trim();
    document_.store.apply((m) => changeEntity(m as never, 'customer', { color: 'blue' }));

    // A relation among them has no color and does not count.
    await selectAll('customer', 'order', 'places');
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
