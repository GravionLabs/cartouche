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
import { ViewMode } from '../../canvas/view-mode';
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
    const document = await registry.open(erDiagramEditor, {
      model,
      name: 'Shop',
    });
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
    // Open offers a file to the importers only when the editor names its ending.
    expect(erDiagramEditor.importPatterns).toEqual(
      module.kind.importers?.flatMap((importer) => importer.filePatterns),
    );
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
      {
        key: 'label',
        text: 'places',
        position: { x: svg.texts[0]!.x, y: svg.texts[0]!.y },
      },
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
      canvas().connectRequested.emit({
        sourceId: 'customer',
        targetId: 'order',
      });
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

  describe('a relationship let go on the empty canvas', () => {
    const dialog = () => element.querySelector<HTMLElement>('cx-cardinality-choice dialog');
    const letGo = async () => {
      canvas().lineLetGo.emit({
        sourceId: 'order',
        at: { x: 900, y: 700 },
        point: { x: 0, y: 0 },
      });
      await settle();
    };
    const said = () => element.querySelector('cx-er-canvas .announcement')!.textContent;

    it('asks the cardinalities, adds an entity and names it in one undo step', async () => {
      const document = await open();
      const before = model(document);

      await letGo();
      expect(dialog()!.querySelector('h2')!.textContent).toBe(
        'Relationship from Order to the new entity',
      );
      expect(model(document)).toBe(before);
      await click('cx-cardinality-choice .add');

      const added = model(document).entities.at(-1)!;
      expect(added.name).toBe('Entity');
      expect(model(document).relationships.at(-1)).toMatchObject({
        from: 'order',
        to: added.id,
        cardinality: { from: 'one', to: 'zero-or-many' },
      });
      expect(document.injector.get(Selection).ids()).toEqual([added.id]);
      expect(said()).toBe('Entity added after Order. Type its name, then press Enter.');

      const field = () => element.querySelector<HTMLInputElement>('input.rename')!;
      await until(() => expect(field()).not.toBeNull());
      field().value = 'Invoice';
      await press(field(), 'Enter');
      expect(model(document).entities.at(-1)!.name).toBe('Invoice');
      document.store.undo();
      expect(model(document)).toBe(before);
      expect(document.store.canUndo()).toBe(false);
    });

    it('adds neither when the dialog is cancelled', async () => {
      const document = await open();
      const before = model(document);

      await letGo();
      await click('cx-cardinality-choice .cancel');

      expect(dialog()).toBeNull();
      expect(model(document)).toBe(before);
      expect(document.store.canUndo()).toBe(false);
      expect(said()).toBe('No relationship added');
    });

    it.each(['view mode', 'a locked document'])('offers nothing in %s', async (mode) => {
      const document = await open();
      if (mode === 'view mode') TestBed.inject(ViewMode).toggle();
      else document.store.lock();

      await letGo();

      expect(dialog()).toBeNull();
    });

    it.each(['view mode', 'locked'])(
      'adds nothing when %s by the time of the choice',
      async (state) => {
        const document = await open();
        const before = model(document);
        await letGo();
        if (state === 'view mode') TestBed.inject(ViewMode).toggle();
        else document.store.lock();

        await click('cx-cardinality-choice .add');

        expect(model(document)).toBe(before);
      },
    );
  });

  it('moves an end of a relationship to another entity', async () => {
    const document = await open();

    canvas().relinked.emit({
      id: 'places',
      sourceId: 'customer',
      targetId: 'customer',
    });
    await settle();

    expect(model(document).relationships[0]).toMatchObject({
      from: 'customer',
      to: 'customer',
    });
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

  describe('attributes on the card', () => {
    const field = () => node('Customer').querySelector<HTMLInputElement>('input.line')!;
    const row = (name: string) =>
      [...node('Customer').querySelectorAll<HTMLElement>('.row')].find(
        (e) => e.querySelector('.attribute')!.textContent === name,
      )!;
    const attributes = (document: OpenDocument) => model(document).entities[0]!.attributes;
    const button = () => node('Customer').querySelector<HTMLButtonElement>('.attribute-bar button');
    const doubleClick = async (target: Element) => {
      target.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
      await settle();
    };
    const type = async (text: string, key = 'Enter') => {
      field().value = text;
      field().dispatchEvent(new Event('input'));
      await press(field(), key);
    };
    async function openSelected(text?: string): Promise<OpenDocument> {
      const document = await open(text ? parseErDiagram(text) : undefined);
      await select(document, 'customer');
      return document;
    }
    beforeEach(() => globalThis.document.body.appendChild(element));
    afterEach(() => element.remove());

    it('offers to add one on the selected entity only, and A does the same', async () => {
      const document = await open();
      expect(element.querySelector('.attribute-bar')).toBeNull();
      await select(document, 'customer');
      expect(element.querySelectorAll('.attribute-bar')).toHaveLength(1);

      button()!.click();
      await settle();
      expect(field().getAttribute('aria-label')).toBe('New attribute');
      expect(globalThis.document.activeElement).toBe(field());
      await press(field(), 'Escape');
      expect(field()).toBeNull();

      await press(element.querySelector('f-flow')!, 'a');
      expect(field().getAttribute('aria-label')).toBe('New attribute');
    });

    it('adds each line as one step of undo and ends with an empty one', async () => {
      const document = await openSelected();
      const before = model(document);
      button()!.click();
      await settle();

      await type('city: text optional');
      expect(field().value).toBe('');
      await type('zip: text');
      await type('');

      expect(field()).toBeNull();
      expect(attributes(document).slice(3)).toEqual([
        { name: 'city', type: 'text', optional: true },
        { name: 'zip', type: 'text' },
      ]);
      document.store.undo();
      expect(attributes(document)).toHaveLength(4);
      document.store.undo();
      expect(model(document)).toBe(before);
    });

    it('keeps a line it cannot read and says why; leaving the field drops it', async () => {
      const document = await openSelected();
      const before = model(document);
      button()!.click();
      await settle();

      await type('a: text nullable');
      expect(node('Customer').querySelector('[role=alert]')!.textContent).toContain('nullable');
      expect(field().value).toBe('a: text nullable');
      field().blur();
      await settle();

      expect(field()).toBeNull();
      expect(model(document)).toBe(before);
    });

    it('does not show the error of a left line on the field for a new attribute', async () => {
      const document = await openSelected();
      const before = model(document);
      await doubleClick(row('email'));
      field().value = 'mail: text nullable';
      // The button keeps the focus in the field, which is left only when the new one takes it.
      button()!.click();
      await settle();

      expect(field().getAttribute('aria-label')).toBe('New attribute');
      expect(field().getAttribute('aria-invalid')).toBeNull();
      expect(node('Customer').querySelector('[role=alert]')).toBeNull();
      expect(model(document)).toBe(before);
    });

    it('adds what can be read when the field is left', async () => {
      const document = await openSelected();
      button()!.click();
      await settle();
      field().value = 'city';
      field().blur();
      await settle();

      expect(attributes(document).at(-1)).toEqual({ name: 'city', type: '' });
      expect(field()).toBeNull();
    });

    it('edits the line of a double clicked attribute as one step', async () => {
      const document = await open();
      const before = model(document);

      // Of the second compartment: the row is not at the place of the attribute in the model.
      await doubleClick(row('phone?'));
      expect(field().value).toBe('phone optional');
      await type('mobile: text unique');

      expect(field()).toBeNull();
      expect(attributes(document)[2]).toEqual({
        name: 'mobile',
        type: 'text',
        unique: true,
      });
      expect(attributes(document)).toHaveLength(3);
      document.store.undo();
      expect(model(document)).toBe(before);
      expect(document.store.canUndo()).toBe(false);
    });

    it.each(['Enter', ' ', 'F2'])(
      'edits a focused attribute with "%s", and goes back to it',
      async (key) => {
        const document = await openSelected();
        row('email').focus();
        await press(row('email'), key);

        expect(field().value).toBe('email: text unique');
        expect(element.querySelector('cx-er-canvas input[aria-label=Name]')).toBeNull();
        await type('mail: text');

        expect(attributes(document)[1]).toEqual({ name: 'mail', type: 'text' });
        expect(globalThis.document.activeElement).toBe(row('mail'));
      },
    );

    it('moves between the rows with the arrows, without moving the selection', async () => {
      const document = await openSelected();
      row('id').focus();
      await press(row('id'), 'ArrowDown');

      expect(globalThis.document.activeElement).toBe(row('email'));
      expect(document.injector.get(Selection).ids()).toEqual(['customer']);
    });

    it('keeps the old line on Escape, and removes the attribute with an empty one', async () => {
      const document = await openSelected();
      const before = model(document);
      await doubleClick(row('email'));
      await type('other', 'Escape');
      expect(model(document)).toBe(before);

      await doubleClick(row('email'));
      await type('');
      expect(attributes(document).map((a) => a.name)).toEqual(['id', 'phone']);
      document.store.undo();
      expect(model(document)).toBe(before);
    });

    it('keeps a name and a type that no line can say', async () => {
      const text = SAMPLE.replace(
        '{ name: phone, optional: true }',
        '{ name: "home phone", type: double precision }',
      );
      const document = await openSelected(text);
      const before = model(document);
      await doubleClick(row('home phone'));
      await type(field().value);
      expect(model(document)).toBe(before);

      await doubleClick(row('home phone'));
      await type('home phone: double precision unique');
      expect(attributes(document)[2]).toEqual({
        name: 'home phone',
        type: 'double precision',
        unique: true,
      });
    });

    it('takes the typed line when saving from the field', async () => {
      const document = await openSelected();
      const save = async () => {
        field().dispatchEvent(
          new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true }),
        );
        await settle();
      };

      await doubleClick(row('email'));
      field().value = 'mail: text';
      await save();
      expect(attributes(document)[1]).toEqual({ name: 'mail', type: 'text' });

      button()!.click();
      await settle();
      field().value = 'city: text';
      await save();
      expect(attributes(document).at(-1)).toEqual({ name: 'city', type: 'text' });
    });

    it('closes an open field without a change when view mode begins', async () => {
      const document = await openSelected();
      const before = model(document);
      await doubleClick(row('email'));
      field().value = 'mail: text';
      TestBed.inject(ViewMode).toggle();
      await settle();

      expect(node('Customer').querySelector('input.line')).toBeNull();
      expect(model(document)).toBe(before);
    });

    it('offers none of it in view mode', async () => {
      const document = await openSelected();
      const before = model(document);
      TestBed.inject(ViewMode).toggle();
      await settle();

      await tryToEdit();
      expect(model(document)).toBe(before);
    });

    it('offers none of it while the document is locked', async () => {
      const document = await openSelected();
      const before = model(document);
      const unlock = document.store.lock();
      await settle();

      await tryToEdit();
      expect(model(document)).toBe(before);
      unlock();
    });

    /** Every way in; none offers a control or opens a field. */
    async function tryToEdit(): Promise<void> {
      expect(element.querySelector('.attribute-bar')).toBeNull();
      expect(element.querySelector('.row[tabindex]')).toBeNull();
      await press(element.querySelector('f-flow')!, 'a');
      await doubleClick(row('email'));
      await press(row('email'), 'Enter');
      await press(row('email'), 'F2');
      expect(node('Customer').querySelector('input.line')).toBeNull();
    }
  });

  describe('the label of a relationship', () => {
    const field = () => element.querySelector<HTMLTextAreaElement>('textarea[aria-label="Label"]');
    const relationOf = (document: OpenDocument, id: string) =>
      model(document).relationships.find((r) => r.id === id)!;
    const textsOf = (id: string) => [
      ...element.querySelectorAll<HTMLElement>(`f-connection[data-cx-id="${id}"] .cx-line-text`),
    ];
    const doubleClick = async (id: string) => {
      textsOf(id)[0]!.dispatchEvent(
        new MouseEvent('dblclick', { bubbles: true, cancelable: true }),
      );
      await settle();
    };
    const key = async (name: string) => {
      element
        .querySelector('f-flow')!
        .dispatchEvent(
          new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }),
        );
      await settle();
    };
    const type = async (value: string, name = 'Enter') => {
      field()!.value = value;
      field()!.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true }));
      await settle();
    };
    const selected = async (...ids: string[]): Promise<OpenDocument> => {
      const document = await open();
      document.injector.get(Selection).set(ids);
      await settle();
      return document;
    };

    it('is edited in place after a double click, as one undo step', async () => {
      const document = await open();
      const before = document.store.model();

      await doubleClick('places');
      expect(field()!.value).toBe('places');
      expect(document.injector.get(Selection).ids()).toEqual(['places']);
      await type('  holds  ');

      expect(relationOf(document, 'places').label).toBe('holds');
      expect(field()).toBeNull();
      expect(element.querySelector('.announcement')!.textContent).toBe('Label changed');
      document.store.undo();
      expect(document.store.model()).toBe(before);
    });

    it.each(['Enter', 'F2'])('is edited with %s while only it is selected', async (name) => {
      await selected('places');

      await key(name);

      expect(field()!.value).toBe('places');
    });

    it.each(['Enter', 'F2'])('starts with %s on a line that has none', async (name) => {
      const document = await selected('contains');

      await key(name);
      expect(field()!.value).toBe('');
      await type('uses');

      expect(relationOf(document, 'contains').label).toBe('uses');
      document.store.undo();
      expect(relationOf(document, 'contains').label).toBeUndefined();
    });

    it('is removed by an empty field', async () => {
      const document = await selected('places');

      await key('F2');
      await type('  ');

      expect(relationOf(document, 'places')).not.toHaveProperty('label');
      expect(element.querySelector('.announcement')!.textContent).toBe('Label removed');
      document.store.undo();
      expect(relationOf(document, 'places').label).toBe('places');
    });

    it('stays as it was after Escape, and after Enter without a change', async () => {
      const document = await selected('places');
      const before = document.store.model();

      await key('Enter');
      await type('other', 'Escape');
      expect(field()).toBeNull();
      await key('Enter');
      await type('places');

      expect(document.store.model()).toBe(before);
      expect(document.store.canUndo()).toBe(false);
    });

    it('is not edited with several elements selected, or with another one', async () => {
      const document = await selected('places', 'contains');

      await key('Enter');
      await key('F2');
      expect(field()).toBeNull();

      document.injector.get(Selection).set(['customer']);
      await settle();
      await key('Enter');
      expect(field()).toBeNull();
    });

    it.each(['view mode', 'a locked document'])('is not offered in %s', async (state) => {
      const document = await selected('places');
      if (state === 'view mode') TestBed.inject(ViewMode).toggle();
      else document.store.lock();
      await settle();

      await doubleClick('places');
      await key('Enter');
      await key('F2');

      expect(field()).toBeNull();
    });
  });
});
