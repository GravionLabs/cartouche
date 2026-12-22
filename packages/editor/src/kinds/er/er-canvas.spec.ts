import { ApplicationRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import {
  drawErRelationships,
  type ErDiagram,
  erDiagramKind,
  layoutErDiagram,
  parseErDiagram,
} from '@gravionlabs/cartouche-er';
import { Canvas } from '../../canvas/canvas';
import { DocumentRegistry, type OpenDocument } from '../../documents/document-registry';
import { provideEditorKinds } from '../../documents/editor-kind';
import { Selection } from '../../documents/view-state';
import { HOST } from '../../host/host-token';
import { MemoryHost } from '../../host/memory-host';
import { DocumentFiles } from '../../shell/document-files';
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
    color: blue
    attributes:
      - { name: id, type: uuid, key: true }
      - { name: email, type: text, unique: true }
      - { name: phone, optional: true }
  - id: order
    name: Order
    color: "#aa5500"
relationships:
  - id: places
    from: customer
    to: order
    label: places
    cardinality: { from: one, to: zero-or-many }
  - id: contains
    from: order
    to: customer
    identifying: true
    cardinality: { from: zero-or-one, to: many }
`;

describe('entity-relationship diagram editor', () => {
  let fixture: ComponentFixture<Shell>;
  let element: HTMLElement;
  let registry: DocumentRegistry;
  let host: MemoryHost;

  beforeEach(async () => {
    host = new MemoryHost();
    TestBed.configureTestingModule({
      providers: [{ provide: HOST, useValue: host }, provideEditorKinds(erDiagramEditor)],
    });
    registry = TestBed.inject(DocumentRegistry);
    fixture = TestBed.createComponent(Shell);
    element = fixture.nativeElement;
    await settle();
  });

  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
    await TestBed.inject(ApplicationRef).whenStable();
  };
  /** On a busy machine f-flow takes longer than `settle`; before that it takes no input. */
  const until = (check: () => void) => vi.waitFor(check, { timeout: 4000 });
  async function drawn(): Promise<void> {
    await settle();
    await until(() => expect(canvas()['rendered']()).toBe(true));
    await settle();
  }
  async function open(model: ErDiagram = parseErDiagram(SAMPLE)): Promise<OpenDocument> {
    const document = await registry.open(erDiagramEditor, { model, name: 'Shop' });
    await drawn();
    return document;
  }
  const canvas = () => fixture.debugElement.query(By.directive(Canvas)).componentInstance as Canvas;
  const model = (document: OpenDocument) => document.store.model() as ErDiagram;
  const node = (name: string) =>
    element.querySelector<HTMLElement>(`[aria-label^="Entity ${name}"]`)!;
  const texts = (parent: Element, selector: string) =>
    [...parent.querySelectorAll(selector)].map((e) => e.textContent?.trim());
  const click = async (selector: string) => {
    element.querySelector<HTMLElement>(selector)!.click();
    await settle();
  };
  const select = async (document: OpenDocument, ...ids: string[]) => {
    document.injector.get(Selection).set(ids);
    await settle();
  };
  const press = async (target: Element, key: string) => {
    target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    await settle();
  };
  const heading = () => texts(element, 'cx-er-inspector .heading > *');

  it('loads its components only when a document is made', async () => {
    const module = await erDiagramEditor.load();
    const { id, label, filePatterns } = module.kind;

    // What the editor knows before the chunk is loaded says the same as the kind.
    expect(erDiagramEditor).toMatchObject({ id, label, filePatterns });
    expect(id).toBe('er-diagram');
    expect(module.kind).toBe(erDiagramKind);
  });

  it('shows on the cards what the SVG shows, at the same places', async () => {
    await open();
    const customer = node('Customer');
    const rect = layoutErDiagram(parseErDiagram(SAMPLE)).elements.get('customer')!;
    const card = customer.querySelector<HTMLElement>('.entity-card')!;

    expect(texts(customer, '.name')).toEqual(['Customer']);
    // The key first, then the others.
    expect(texts(customer, '.attribute')).toEqual(['id', 'email', 'phone?']);
    expect(texts(customer, '.marks')).toEqual(['PK', 'U', '']);
    expect(texts(customer, '.type')).toEqual(['uuid', 'text', '']);
    expect(customer.querySelectorAll('ul.part')).toHaveLength(2);
    expect(card.style.getPropertyValue('--accent')).toBe('var(--h-blue-500)');
    expect(card.style.height).toBe(`${rect.height}px`);
    expect(card.style.minWidth).toBe(`${rect.width}px`);
    expect(node('Order').querySelector('ul.part')).toBeNull();
    expect(canvas().nodes()[0]!.position).toEqual({ x: rect.x, y: rect.y });
  });

  it('shows a name with a line break on one line, as the SVG does, and edits it as stored', async () => {
    const text = SAMPLE.replace('name: Customer\n', 'name: "Customer\\naccount"\n');
    const document = await open(parseErDiagram(text));
    expect(model(document).entities[0]!.name).toBe('Customer\naccount');
    const name = () => node('Customer').querySelector('.name')!;

    expect(name().textContent).toBe('Customer account');

    name().dispatchEvent(new MouseEvent('dblclick'));
    await settle();
    const field = element.querySelector<HTMLInputElement>('.rename')!;
    // The field has the stored name, not that of the card; an input itself drops the break.
    expect(field.value).toBe('Customeraccount');
    await press(field, 'Escape');
    expect(model(document).entities[0]!.name).toBe('Customer\naccount');
  });

  it('draws the lines, signs, dashes and labels of the SVG', async () => {
    await open();
    const diagram = parseErDiagram(SAMPLE);
    const svg = drawErRelationships(diagram, layoutErDiagram(diagram));
    const [places, contains] = canvas().connections();

    expect(places!.path).toEqual(svg.relationships[0]!.points);
    expect(places).toMatchObject({
      startMarker: 'one-start',
      endMarker: 'zero-or-many-end',
      dashed: true,
      label: 'Relationship from Customer (exactly one) to Order (zero or many), places',
    });
    expect(places!.texts).toEqual([
      { key: 'label', text: 'places', position: { x: svg.texts[0]!.x, y: svg.texts[0]!.y } },
    ]);
    expect(contains).toMatchObject({ dashed: false, texts: [] });
    expect(
      [...element.querySelectorAll('[data-marker]')].map((e) => e.getAttribute('data-marker')),
    ).toContain('zero-or-one-start');
  });

  it('offers the first entity in an empty diagram, and adds further ones', async () => {
    const document = await open(erDiagramKind.create('Empty'));

    await click('.empty-diagram button');
    await click('[data-action=add-entity]');

    expect(model(document).entities.map((e) => e.name)).toEqual(['Entity', 'Entity2']);
    expect(element.querySelector('.empty-diagram')).toBeNull();
    expect(document.injector.get(Selection).ids()).toEqual(['entity2']);
  });

  it('moves an entity as one undo step', async () => {
    const document = await open();
    const before = model(document);

    canvas().moved.emit([{ id: 'order', position: { x: 800, y: 40 } }]);
    await settle();

    expect(model(document).entities[1]!.position).toEqual({ x: 800, y: 40 });
    document.store.undo();
    expect(model(document)).toBe(before);
  });

  it('renames an entity in place, with F2 and a double click', async () => {
    const document = await open();
    await select(document, 'order');
    await press(element.querySelector('f-flow')!, 'F2');
    const field = () => element.querySelector<HTMLInputElement>('.rename')!;

    field().value = 'Purchase';
    await press(field(), 'Enter');
    expect(model(document).entities[1]!.name).toBe('Purchase');

    node('Purchase').querySelector('.name')!.dispatchEvent(new MouseEvent('dblclick'));
    await settle();
    field().value = 'Other';
    await press(field(), 'Escape');
    expect(model(document).entities[1]!.name).toBe('Purchase');
  });

  it('deletes a selected entity with its relationships', async () => {
    const document = await open();
    await select(document, 'order');

    await click('[data-action=delete]');

    expect(model(document).entities.map((e) => e.id)).toEqual(['customer']);
    expect(model(document).relationships).toEqual([]);
  });

  describe('a drawn line', () => {
    const dialog = () => element.querySelector('cx-cardinality-choice dialog');
    const draw = async () => {
      canvas().connectRequested.emit({ sourceId: 'customer', targetId: 'order' });
      await settle();
    };

    it('asks for both cardinalities and becomes a relationship in one undo step', async () => {
      const document = await open();
      const before = model(document);
      await draw();
      const [from, to] = [...dialog()!.querySelectorAll('select')];

      expect(dialog()!.querySelector('h2')!.textContent).toContain('from Customer to Order');
      expect([from!.value, to!.value]).toEqual(['one', 'zero-or-many']);
      from!.value = 'zero-or-one';
      to!.value = 'many';
      await click('cx-cardinality-choice .add');

      expect(model(document).relationships.at(-1)).toMatchObject({
        from: 'customer',
        to: 'order',
        cardinality: { from: 'zero-or-one', to: 'many' },
      });
      expect(dialog()).toBeNull();
      document.store.undo();
      expect(model(document)).toBe(before);
    });

    it('creates nothing when the choice is left', async () => {
      const document = await open();
      const before = model(document);

      await draw();
      await click('cx-cardinality-choice .cancel');
      await draw();
      await press(dialog()!, 'Escape');

      expect(dialog()).toBeNull();
      expect(model(document)).toBe(before);
    });
  });

  it('moves an end of a relationship to another entity', async () => {
    const document = await open();

    canvas().relinked.emit({ id: 'places', sourceId: 'customer', targetId: 'customer' });
    await settle();

    expect(model(document).relationships[0]).toMatchObject({ from: 'customer', to: 'customer' });
  });

  it('shows the name of the diagram or of the selection in the inspector', async () => {
    const document = await open();
    expect(heading()).toEqual(['Diagram', 'Shop']);

    await select(document, 'order');
    expect(heading()).toEqual(['Entity', 'Order']);
    await select(document, 'places');
    expect(heading()).toEqual(['Relationship', 'places']);
    await select(document, 'contains');
    expect(heading()).toEqual(['Relationship', 'Order → Customer']);
    await select(document, 'order', 'customer');
    expect(heading()).toEqual(['Selection', '2 elements']);

    await click('cx-er-inspector .footer button');
    expect(model(document).entities).toEqual([]);
    expect(heading()).toEqual(['Diagram', 'Shop']);
  });

  it('opens a file as it is and saves a new one with the ending of the kind', async () => {
    const files = TestBed.inject(DocumentFiles);
    host.writeFile('shop.er.yaml', SAMPLE);
    host.pickNext('shop.er.yaml');
    await files.open();
    await drawn();

    const [opened] = registry.documents();
    expect(opened!.store.kind.id).toBe('er-diagram');
    expect(opened!.store.dirty()).toBe(false);

    const added = await open(erDiagramKind.create('New'));
    await files.saveAs(added);
    expect(host.readFile('Shop.er.yaml')).toContain('kind: er-diagram');
  });

  it.each(['shop.er.json', 'shop.json'])('offers to save %s as shop.er.yaml', async (name) => {
    const files = TestBed.inject(DocumentFiles);
    host.writeFile(name, JSON.stringify({ ...parseErDiagram(SAMPLE) }));
    host.pickNext(name);
    await files.open();
    await drawn();

    await files.save();

    expect(host.readFile('shop.er.yaml')).toContain('kind: er-diagram');
  });
});
