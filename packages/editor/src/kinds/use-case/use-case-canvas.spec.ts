import { ApplicationRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import {
  drawUseCaseRelations,
  layoutUseCaseDiagram,
  parseUseCaseDiagram,
  type UseCaseDiagram,
  useCaseDiagramKind,
} from '@gravionlabs/cartouche-uml';
import { Canvas } from '../../canvas/canvas';
import { ViewMode } from '../../canvas/view-mode';
import { DocumentRegistry, type OpenDocument } from '../../documents/document-registry';
import { provideEditorKinds } from '../../documents/editor-kind';
import { Selection } from '../../documents/view-state';
import { HOST } from '../../host/host-token';
import { MemoryHost } from '../../host/memory-host';
import { DocumentFiles } from '../../shell/document-files';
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
    color: blue
  - id: shop
    type: system
    name: Shop
  - id: order
    name: Order goods
    parent: shop
  - id: pay
    name: Pay
    parent: shop
  - id: vip
    type: actor
    name: Regular
  - id: empty
    type: system
    name: Empty
relations:
  - id: orders
    kind: association
    from: customer
    to: order
  - id: includes
    kind: include
    from: order
    to: pay
    label: always
  - id: is
    kind: generalization
    from: vip
    to: customer
`;

/** A use case and a line lie on an empty system, which comes after them. */
const COVERED = `kind: use-case-diagram
version: 1
name: Shop
elements:
  - id: customer
    type: actor
    name: Customer
    position: { x: 0, y: 100 }
  - id: order
    name: Order
    position: { x: 260, y: 130 }
  - id: pay
    name: Pay
    position: { x: 600, y: 130 }
  - id: empty
    type: system
    name: Empty
    position: { x: 220, y: 80 }
relations:
  - id: orders
    kind: association
    from: customer
    to: order
  - id: pays
    kind: association
    from: customer
    to: pay
`;

describe('use case diagram editor', () => {
  let fixture: ComponentFixture<Shell>;
  let element: HTMLElement;
  let registry: DocumentRegistry;
  let host: MemoryHost;

  beforeEach(async () => {
    host = new MemoryHost();
    TestBed.configureTestingModule({
      providers: [{ provide: HOST, useValue: host }, provideEditorKinds(useCaseDiagramEditor)],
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
  async function drawn(): Promise<void> {
    await settle();
    await vi.waitFor(() => expect(canvas()['rendered']()).toBe(true), { timeout: 4000 });
    await settle();
  }
  async function open(model: UseCaseDiagram = parseUseCaseDiagram(SAMPLE)): Promise<OpenDocument> {
    const document = await registry.open(useCaseDiagramEditor, { model, name: 'Shop' });
    await drawn();
    return document;
  }
  const canvas = () => fixture.debugElement.query(By.directive(Canvas)).componentInstance as Canvas;
  const model = (document: OpenDocument) => document.store.model() as UseCaseDiagram;
  const elementOf = (document: OpenDocument, id: string) =>
    model(document).elements.find((e) => e.id === id);
  const named = (label: string) =>
    element.querySelector<HTMLElement>(`[aria-label^="${label}"]:is(.f-node, .f-group)`)!;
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
  const heading = () =>
    [...element.querySelectorAll('cx-use-case-inspector .heading > *')].map((e) =>
      e.textContent?.trim(),
    );

  it('loads its components only when a document is made', async () => {
    const module = await useCaseDiagramEditor.load();
    const { id, label, filePatterns } = module.kind;

    expect(useCaseDiagramEditor).toMatchObject({ id, label, filePatterns });
    expect(module.kind).toBe(useCaseDiagramKind);
  });

  it('shows what the SVG shows, at the same places', async () => {
    await open();
    const diagram = parseUseCaseDiagram(SAMPLE);
    const layout = layoutUseCaseDiagram(diagram);
    const rect = (id: string) => layout.elements.get(id)!;
    const boxOf = (id: string) => ({ position: { x: rect(id).x, y: rect(id).y } });

    expect(canvas().groups()).toMatchObject(
      ['shop', 'empty'].map((id) => ({
        id,
        ...boxOf(id),
        size: { width: rect(id).width, height: rect(id).height },
      })),
    );
    expect(canvas().nodes()).toMatchObject(
      ['customer', 'order', 'pay', 'vip'].map((id) => ({ id, ...boxOf(id) })),
    );
    const drawing = drawUseCaseRelations(diagram, layout);
    expect(
      canvas()
        .connections()
        .map(({ path }) => path),
    ).toEqual(drawing.relations.map(({ points }) => points));
    expect(
      canvas()
        .connections()
        .map(({ dashed, endMarker }) => [dashed, endMarker]),
    ).toEqual([
      [undefined, undefined],
      [true, 'arrow'],
      [undefined, 'triangle'],
    ]);
    expect(
      canvas()
        .connections()
        .flatMap(({ texts }) => texts!.map(({ text, position }) => [text, position])),
    ).toEqual(drawing.texts.map(({ text, x, y }) => [text, { x, y }]));
    expect(element.querySelectorAll('.element-actor path')).toHaveLength(2);
    expect(element.querySelectorAll('.element-use-case')).toHaveLength(2);
    expect(element.querySelectorAll('.element-system')).toHaveLength(2);
    expect(named('Actor Customer, «person»').textContent).toContain('«person»');
  });

  it('draws an empty system below a line and a use case that lie on it', async () => {
    await open(parseUseCaseDiagram(COVERED));

    expect(canvas().groups()).toMatchObject([{ id: 'empty', holds: false }]);
    expect(
      canvas()
        .nodes()
        .map(({ id }) => id),
    ).toEqual(['customer', 'order', 'pay']);
    const system = named('System Empty');
    expect(system.classList).toContain('f-group');
    expect(system.getAttribute('aria-label')).toBe('System Empty');
    expect(system.querySelector('.element-system.holds')).toBeNull();
    // What is later in the document lies on top.
    for (const above of [named('Use case Order'), element.querySelector('.f-connection')!]) {
      expect(system.compareDocumentPosition(above)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    }
  });

  it('changes nothing by opening', async () => {
    const document = await open();

    expect(document.store.canUndo()).toBe(false);
    expect(model(document)).toEqual(parseUseCaseDiagram(SAMPLE));
  });

  it('saves a new diagram with the ending of the kind', async () => {
    const document = await open(useCaseDiagramKind.create('New'));

    await TestBed.inject(DocumentFiles).saveAs(document);

    expect(host.readFile('Shop.uml.yaml')).toContain('kind: use-case-diagram');
  });

  it('adds a use case, an actor and a system, selects and deletes them', async () => {
    const document = await open({ ...parseUseCaseDiagram(SAMPLE), elements: [], relations: [] });
    await click('cx-use-case-canvas .empty-diagram button');
    await click('[data-action="add-actor"]');
    await click('[data-action="add-system"]');

    expect(model(document).elements.map(({ type }) => type)).toEqual([
      'use-case',
      'actor',
      'system',
    ]);
    expect(document.injector.get(Selection).ids()).toEqual(['system']);
    expect(heading()).toEqual(['System', 'System']);

    await click('cx-use-case-inspector .footer button');

    expect(model(document).elements).toHaveLength(2);
  });

  it('moves the use cases with their system, as one undo step', async () => {
    const document = await open();
    const places = () => layoutUseCaseDiagram(model(document)).elements;
    const before = places();
    const { x, y } = before.get('shop')!;
    canvas().moved.emit([{ id: 'shop', position: { x: x + 300, y: y + 20 } }]);
    await settle();

    for (const id of ['shop', 'order', 'pay']) {
      expect(places().get(id)).toMatchObject({
        x: before.get(id)!.x + 300,
        y: before.get(id)!.y + 20,
      });
    }
    document.store.undo();
    expect(model(document)).toEqual(parseUseCaseDiagram(SAMPLE));
  });

  it('marks the system a use case would be dropped into', async () => {
    await open();
    const marked = () =>
      [...element.querySelectorAll('.drop-target .name')].map((e) => e.textContent);
    const { x, y } = layoutUseCaseDiagram(parseUseCaseDiagram(SAMPLE)).elements.get('empty')!;
    const at = { x: x + 5, y: y + 5 };

    canvas().draggedOver.emit({ ids: ['pay'], at });
    await settle();
    expect(marked()).toEqual(['Empty']);
    canvas().draggedOver.emit({ ids: ['vip'], at });
    await settle();
    expect(marked()).toEqual([]);
    canvas().draggedOver.emit({ ids: ['pay'], at });
    canvas().draggedOver.emit(undefined);
    await settle();
    expect(marked()).toEqual([]);
  });

  it('drops a use case into an empty system in one step, and says so', async () => {
    const document = await open();
    const before = model(document);
    const { x, y } = layoutUseCaseDiagram(before).elements.get('empty')!;
    const at = { x: x + 5, y: y + 5 };

    canvas().moved.emit([{ id: 'pay', position: at, at }]);
    await settle();

    expect(elementOf(document, 'pay')?.parent).toBe('empty');
    expect(spoken()).toBe('Pay moved into Empty');
    expect(model(document).relations).toEqual(before.relations);
    document.store.undo();
    expect(model(document)).toBe(before);
  });

  const parentField = () =>
    element.querySelector<HTMLSelectElement>('cx-use-case-inspector select[name=parent]');
  const inspectorSpoken = () =>
    element.querySelector('cx-use-case-inspector .announcement')!.textContent;

  it('puts one use case into a system with the field Parent of the inspector', async () => {
    const document = await open();
    const before = model(document);
    await select(document, 'pay');
    const field = parentField()!;

    expect(field.value).toBe('shop');
    expect([...field.options].map((o) => o.textContent?.trim())).toEqual(['None', 'Shop', 'Empty']);
    field.value = 'empty';
    field.dispatchEvent(new Event('change'));
    await settle();

    expect(elementOf(document, 'pay')?.parent).toBe('empty');
    expect(inspectorSpoken()).toBe('Pay moved into Empty');
    expect(parentField()!.value).toBe('empty');
    document.store.undo();
    expect(model(document)).toBe(before);
  });

  it('has no field Parent for an actor or a system', async () => {
    const document = await open();
    for (const id of ['customer', 'shop']) {
      await select(document, id);
      expect(parentField()).toBeNull();
    }
  });

  it('puts several use cases out of their system with the field Inside', async () => {
    const document = await open();
    const before = model(document);
    await select(document, 'order', 'pay');
    const field = parentField()!;

    expect(field.closest('label')!.textContent).toContain('Inside');
    field.value = '';
    await click('cx-use-case-inspector [data-action="move-into"]');

    expect(elementOf(document, 'order')?.parent).toBeUndefined();
    expect(elementOf(document, 'pay')?.parent).toBeUndefined();
    expect(inspectorSpoken()).toBe('Order goods and Pay moved out of Shop');
    document.store.undo();
    expect(model(document)).toBe(before);
  });

  it('renames an element in place, also a system with use cases inside', async () => {
    const document = await open();
    for (const [id, label] of [
      ['customer', 'Actor Customer'],
      ['pay', 'Use case Pay'],
      ['shop', 'System Shop'],
    ] as const) {
      await select(document, id);
      await press(named(label), 'F2');
      const field = await vi.waitFor(() => {
        const found = element.querySelector<HTMLTextAreaElement>('cx-use-case-canvas .rename')!;
        expect(found).not.toBeNull();
        return found;
      });
      field.value = `${id} renamed`;
      await press(field, 'Enter');

      expect(elementOf(document, id)?.name).toBe(`${id} renamed`);
    }
  });

  it('selects a relation, names its ends in the inspector and deletes it', async () => {
    const document = await open();
    await select(document, 'includes');

    expect(heading()).toEqual(['Include', 'Order goods → Pay']);

    await click('cx-use-case-inspector .footer button');

    expect(model(document).relations.map(({ id }) => id)).toEqual(['orders', 'is']);
  });

  const choice = () => element.querySelector('cx-relation-choice dialog');
  const options = () => [...choice()!.querySelectorAll<HTMLButtonElement>('.kind')];
  const spoken = () => element.querySelector('cx-use-case-canvas .announcement')!.textContent;
  const connect = async (sourceId: string, targetId: string) => {
    canvas().connectRequested.emit({ sourceId, targetId });
    await settle();
  };

  it.each([
    ['association', 'from the actor', 'vip', 'pay', 'vip', 'pay'],
    ['association', 'from the use case', 'pay', 'vip', 'vip', 'pay'],
    ['generalization', 'between actors', 'customer', 'customer2', 'customer', 'customer2'],
  ])(
    'adds an %s drawn %s without a question, as one step',
    async (kind, _, sourceId, targetId, from, to) => {
      const sample = parseUseCaseDiagram(SAMPLE);
      const extra = { id: 'customer2', type: 'actor' as const, name: 'Guest' };
      const document = await open({ ...sample, elements: [...sample.elements, extra] });
      const before = model(document);

      await connect(sourceId, targetId);

      expect(choice()).toBeNull();
      const added = model(document).relations.at(-1)!;
      expect(added).toMatchObject({ kind, from, to });
      expect(document.injector.get(Selection).ids()).toEqual([added.id]);
      expect(spoken()).toContain('added');
      document.store.undo();
      expect(model(document)).toBe(before);
    },
  );

  it('asks what a line between two use cases is, in words, with the keyboard', async () => {
    const document = await open();
    const before = model(document);

    await connect('pay', 'order');

    expect(choice()!.querySelector('h2')!.textContent).toBe('Relation from Pay to Order goods');
    // An include back would close a circle.
    expect(options().map((o) => o.dataset['kind'])).toEqual(['extend', 'generalization']);
    expect(options()[0]!.textContent).toContain('Pay extends Order goods');
    expect(globalThis.document.activeElement).toBe(options()[0]);
    expect(model(document)).toBe(before);
    await press(options()[0]!, 'ArrowDown');
    expect(globalThis.document.activeElement).toBe(options()[1]);
    options()[1]!.click();
    await settle();

    expect(choice()).toBeNull();
    expect(model(document).relations.at(-1)).toMatchObject({
      kind: 'generalization',
      from: 'pay',
      to: 'order',
    });
    document.store.undo();
    expect(model(document)).toBe(before);
  });

  it('changes nothing when the choice is left with Escape or Cancel', async () => {
    const document = await open();

    await connect('order', 'pay');
    expect(options().map((o) => o.querySelector('.meaning')!.textContent)).toEqual([
      'Order goods includes Pay',
      'Order goods extends Pay',
      'Order goods is a special kind of Pay',
    ]);
    await press(options()[0]!, 'Escape');
    expect(choice()).toBeNull();
    await connect('order', 'pay');
    await click('cx-relation-choice .cancel');

    expect(choice()).toBeNull();
    expect(document.store.canUndo()).toBe(false);
    expect(spoken()).toContain('No relation added');
  });

  it.each([
    ['customer', 'shop', 'No relation between Customer and Shop: a system has no relations'],
    ['empty', 'pay', 'a system has no relations'],
    ['pay', 'pay', 'Pay cannot be related to itself'],
    ['customer', 'vip', 'the generalizations would run in a circle'],
  ])('adds nothing for a line from %s to %s and says why', async (sourceId, targetId, why) => {
    const document = await open();

    await connect(sourceId, targetId);

    expect(choice()).toBeNull();
    expect(document.store.canUndo()).toBe(false);
    expect(spoken()).toContain(why);
  });

  it('moves an end of a relation in one step, only where its kind allows it', async () => {
    const document = await open();
    const before = model(document);
    const relink = async (id: string, sourceId: string, targetId: string) => {
      canvas().relinked.emit({ id, sourceId, targetId });
      await settle();
    };

    expect(
      canvas()
        .connections()
        .some(({ fixedEnds }) => fixedEnds),
    ).toBe(false);
    await relink('includes', 'order', 'customer');
    expect(model(document)).toBe(before);
    expect(spoken()).toContain('Include cannot lead from Order goods to Customer');
    await relink('orders', 'customer', 'shop');
    expect(model(document)).toBe(before);

    await relink('orders', 'vip', 'order');
    expect(model(document).relations[0]).toMatchObject({ from: 'vip', to: 'order' });
    document.store.undo();
    expect(model(document)).toBe(before);
  });

  it('explains the four kinds of lines in a legend', async () => {
    await open();

    expect(
      [...element.querySelectorAll('cx-relation-legend li')].map((li) => li.textContent?.trim()),
    ).toEqual(['Association', 'Include «include»', 'Extend «extend»', 'Generalization']);
  });

  it('shows the name of the diagram or of the selection in the inspector', async () => {
    const document = await open();

    expect(heading()).toEqual(['Diagram', 'Shop']);

    await select(document, 'customer');
    expect(heading()).toEqual(['Actor', 'Customer']);

    await select(document, 'customer', 'pay');
    expect(heading()).toEqual(['Selection', '2 elements']);
  });

  it('lays out anew and changes the direction', async () => {
    const document = await open();
    canvas().moved.emit([{ id: 'vip', position: { x: 900, y: 40 } }]);
    await settle();
    await click('[data-action=layout]');
    await click('[data-layout=anew]');

    expect(model(document).elements.some((e) => e.position)).toBe(false);

    await click('[data-action=layout]');
    await click('[data-direction=top-bottom]');

    expect(model(document).direction).toBe('top-bottom');
  });

  describe('the label of a relation', () => {
    const field = () => element.querySelector<HTMLTextAreaElement>('textarea[aria-label="Label"]');
    const relationOf = (document: OpenDocument, id: string) =>
      model(document).relations.find((r) => r.id === id)!;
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

      await doubleClick('includes');
      expect(field()!.value).toBe('always');
      expect(document.injector.get(Selection).ids()).toEqual(['includes']);
      await type('  holds  ');

      expect(relationOf(document, 'includes').label).toBe('holds');
      expect(field()).toBeNull();
      expect(element.querySelector('.announcement')!.textContent).toBe('Label changed');
      document.store.undo();
      expect(document.store.model()).toBe(before);
    });

    it.each(['Enter', 'F2'])('is edited with %s while only it is selected', async (name) => {
      await selected('includes');

      await key(name);

      expect(field()!.value).toBe('always');
    });

    it.each(['Enter', 'F2'])('starts with %s on a line that has none', async (name) => {
      const document = await selected('orders');

      await key(name);
      expect(field()!.value).toBe('');
      await type('uses');

      expect(relationOf(document, 'orders').label).toBe('uses');
      document.store.undo();
      expect(relationOf(document, 'orders').label).toBeUndefined();
    });

    it('is removed by an empty field', async () => {
      const document = await selected('includes');

      await key('F2');
      await type('  ');

      expect(relationOf(document, 'includes')).not.toHaveProperty('label');
      expect(element.querySelector('.announcement')!.textContent).toBe('Label removed');
      document.store.undo();
      expect(relationOf(document, 'includes').label).toBe('always');
    });

    it('stays as it was after Escape, and after Enter without a change', async () => {
      const document = await selected('includes');
      const before = document.store.model();

      await key('Enter');
      await type('other', 'Escape');
      expect(field()).toBeNull();
      await key('Enter');
      await type('always');

      expect(document.store.model()).toBe(before);
      expect(document.store.canUndo()).toBe(false);
    });

    it('is not edited with several elements selected, or with another one', async () => {
      const document = await selected('includes', 'orders');

      await key('Enter');
      await key('F2');
      expect(field()).toBeNull();

      document.injector.get(Selection).set(['pay']);
      await settle();
      await key('Enter');
      expect(field()).toBeNull();
    });

    it.each(['view mode', 'a locked document'])('is not offered in %s', async (state) => {
      const document = await selected('includes');
      if (state === 'view mode') TestBed.inject(ViewMode).toggle();
      else document.store.lock();
      await settle();

      await doubleClick('includes');
      await key('Enter');
      await key('F2');

      expect(field()).toBeNull();
    });

    it('is started by a double click on «include», which stands for a relation without one', async () => {
      const document = await open(parseUseCaseDiagram(SAMPLE.replace('    label: always\n', '')));

      await doubleClick('includes');
      expect(field()!.value).toBe('');
      await type('at the end');

      expect(relationOf(document, 'includes').label).toBe('at the end');
    });
  });
});
