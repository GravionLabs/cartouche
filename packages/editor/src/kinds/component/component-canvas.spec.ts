import { ApplicationRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import {
  type ComponentDiagram,
  componentDiagramKind,
  drawComponentRelations,
  layoutComponentDiagram,
  parseComponentDiagram,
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
  - id: web
    name: Web
    parent: shop
  - id: orders
    name: Orders
    stereotype: service
    color: blue
    parent: shop
  - id: cart
    name: Cart
    parent: orders
  - id: api
    type: interface
    name: Orders API
  - id: empty
    type: package
    name: Empty
relations:
  - id: provides
    kind: provides
    from: orders
    to: api
  - id: requires
    kind: requires
    from: web
    to: api
  - id: depends
    kind: depends-on
    from: web
    to: empty
    label: reads
`;

describe('component diagram editor', () => {
  let fixture: ComponentFixture<Shell>;
  let element: HTMLElement;
  let registry: DocumentRegistry;
  let host: MemoryHost;

  beforeEach(async () => {
    host = new MemoryHost();
    TestBed.configureTestingModule({
      providers: [{ provide: HOST, useValue: host }, provideEditorKinds(componentDiagramEditor)],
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
  async function open(
    model: ComponentDiagram = parseComponentDiagram(SAMPLE),
  ): Promise<OpenDocument> {
    const document = await registry.open(componentDiagramEditor, { model, name: 'Shop' });
    await drawn();
    return document;
  }
  const canvas = () => fixture.debugElement.query(By.directive(Canvas)).componentInstance as Canvas;
  const model = (document: OpenDocument) => document.store.model() as ComponentDiagram;
  const elementOf = (document: OpenDocument, id: string) =>
    model(document).elements.find((e) => e.id === id);
  const layout = (document: OpenDocument) => layoutComponentDiagram(model(document)).elements;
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
    [...element.querySelectorAll('cx-component-inspector .heading > *')].map((e) =>
      e.textContent?.trim(),
    );

  it('loads its components only when a document is made', async () => {
    const module = await componentDiagramEditor.load();
    const { id, label, filePatterns } = module.kind;

    expect(componentDiagramEditor).toMatchObject({ id, label, filePatterns });
    expect(module.kind).toBe(componentDiagramKind);
  });

  it('shows what the SVG shows, at the same places, also inside other elements', async () => {
    await open();
    const diagram = parseComponentDiagram(SAMPLE);
    const { elements } = layoutComponentDiagram(diagram);
    const rect = (id: string) => elements.get(id)!;
    const boxOf = (id: string) => ({ position: { x: rect(id).x, y: rect(id).y } });

    expect(canvas().groups()).toMatchObject(
      ['shop', 'orders'].map((id) => ({
        id,
        ...boxOf(id),
        size: { width: rect(id).width, height: rect(id).height },
      })),
    );
    expect(canvas().nodes()).toMatchObject(
      ['web', 'cart', 'api', 'empty'].map((id) => ({ id, ...boxOf(id) })),
    );
    expect(
      canvas()
        .nodes()
        .map(({ parentId }) => parentId),
    ).toEqual(['shop', 'orders', undefined, undefined]);
    const drawing = drawComponentRelations(diagram, layoutComponentDiagram(diagram));
    expect(
      canvas()
        .connections()
        .map(({ path }) => path),
    ).toEqual(drawing.relations.map(({ points }) => points));
    expect(
      canvas()
        .connections()
        .flatMap(({ texts }) => texts!.map(({ text, position }) => [text, position])),
    ).toEqual(drawing.texts.map(({ text, x, y }) => [text, { x, y }]));
    expect(element.querySelectorAll('.element-folder')).toHaveLength(2);
    expect(element.querySelectorAll('.element-frame')).toHaveLength(1);
    expect(element.querySelectorAll('.element-card')).toHaveLength(2);
    expect(element.querySelectorAll('.element-circle circle')).toHaveLength(1);
    expect(element.querySelectorAll('.element-circle .socket')).toHaveLength(
      drawing.sockets.length,
    );
    expect(named('Component Orders, «service»').textContent).toContain('«service»');
  });

  it('changes nothing by opening', async () => {
    const document = await open();

    expect(document.store.canUndo()).toBe(false);
    expect(model(document)).toEqual(parseComponentDiagram(SAMPLE));
  });

  it('saves a new diagram with the ending of the kind', async () => {
    const document = await open(componentDiagramKind.create('New'));

    await TestBed.inject(DocumentFiles).saveAs(document);

    expect(host.readFile('Shop.uml.yaml')).toContain('kind: component-diagram');
  });

  it('adds a component, a package and an interface, selects and deletes them', async () => {
    const document = await open({ ...parseComponentDiagram(SAMPLE), elements: [], relations: [] });
    await click('cx-component-canvas .empty-diagram button');
    await click('[data-action="add-package"]');
    await click('[data-action="add-interface"]');

    expect(model(document).elements.map(({ type }) => type)).toEqual([
      'component',
      'package',
      'interface',
    ]);
    expect(document.injector.get(Selection).ids()).toEqual(['interface']);
    expect(heading()).toEqual(['Interface', 'Interface']);

    canvas().deleteRequested.emit(['interface']);
    await settle();

    expect(model(document).elements).toHaveLength(2);
  });

  it('moves the elements inside with a package, as one undo step', async () => {
    const document = await open();
    const before = layout(document);
    const { x, y } = before.get('shop')!;
    canvas().moved.emit([{ id: 'shop', position: { x: x + 300, y: y + 20 } }]);
    await settle();

    for (const id of ['shop', 'web', 'orders', 'cart']) {
      expect(layout(document).get(id)).toMatchObject({
        x: before.get(id)!.x + 300,
        y: before.get(id)!.y + 20,
      });
    }
    document.store.undo();
    expect(model(document)).toEqual(parseComponentDiagram(SAMPLE));
  });

  it('marks the element that would take what is dragged, and drops into it as one step', async () => {
    const document = await open();
    const before = model(document);
    const { x, y, width, height } = layout(document).get('empty')!;
    const at = { x: x + width / 2, y: y + height / 2 };
    const marked = () =>
      [...element.querySelectorAll('.drop-target .name')].map((e) => e.textContent);

    // A package goes into no component.
    const cart = layout(document).get('cart')!;
    canvas().draggedOver.emit({ ids: ['empty'], at: { x: cart.x + 5, y: cart.y + 5 } });
    await settle();
    expect(marked()).not.toContain('Cart');

    canvas().draggedOver.emit({ ids: ['api'], at });
    await settle();
    expect(marked()).toEqual(['Empty']);
    canvas().draggedOver.emit(undefined);
    await settle();
    expect(marked()).toEqual([]);

    canvas().moved.emit([{ id: 'api', position: { x: x + 10, y: y + 30 }, at }]);
    await settle();
    expect(elementOf(document, 'api')?.parent).toBe('empty');
    expect(model(document).relations).toHaveLength(3);
    expect(element.querySelector('cx-component-canvas .announcement')!.textContent).toBe(
      'Orders API moved into Empty',
    );
    document.store.undo();
    expect(model(document)).toBe(before);
  });

  it('puts elements into others and out again from the inspector', async () => {
    const document = await open();
    const list = () =>
      element.querySelector<HTMLSelectElement>('cx-component-inspector [name=parent]')!;
    const options = () => [...list().options].map((o) => o.textContent!.trim());
    const said = () => element.querySelector('cx-component-inspector .announcement')!.textContent;

    // A package goes only into a package.
    await select(document, 'empty');
    expect(options()).toEqual(['None', 'Shop']);

    await select(document, 'cart');
    expect(options()).toEqual(['None', 'Shop', 'Web', 'Orders', 'Empty']);
    expect(list().value).toBe('orders');
    list().value = 'empty';
    list().dispatchEvent(new Event('change'));
    await settle();
    expect(elementOf(document, 'cart')?.parent).toBe('empty');
    expect(said()).toBe('Cart moved into Empty');

    await select(document, 'cart', 'web');
    expect(options()).toEqual(['Different parents', 'No parent', 'Shop', 'Orders', 'Empty']);
    list().value = '';
    await click('[data-action=move-into]');
    expect(['cart', 'web'].map((id) => elementOf(document, id)?.parent)).toEqual([
      undefined,
      undefined,
    ]);
    expect(said()).toBe('Web and Cart moved out of Shop and Empty');
    expect(model(document).relations).toHaveLength(3);
  });

  it('renames an element in place, also one with others inside', async () => {
    const document = await open();
    for (const [id, label] of [
      ['orders', 'Component Orders'],
      ['api', 'Interface Orders API'],
      ['shop', 'Package Shop'],
    ] as const) {
      await select(document, id);
      await press(named(label), 'F2');
      const field = await vi.waitFor(() => {
        const found = element.querySelector<HTMLTextAreaElement>('cx-component-canvas .rename')!;
        expect(found).not.toBeNull();
        return found;
      });
      field.value = `${id} renamed`;
      await press(field, 'Enter');

      expect(elementOf(document, id)?.name).toBe(`${id} renamed`);
    }
  });

  it('selects a relation, names it in the inspector and deletes it', async () => {
    const document = await open();
    await select(document, 'depends');

    expect(heading()).toEqual(['Dependency', 'Web → Empty']);

    await click('cx-component-inspector .footer button');

    expect(model(document).relations.map(({ id }) => id)).toEqual(['provides', 'requires']);
  });

  const choice = () => element.querySelector('cx-relation-choice dialog');
  const spoken = () => element.querySelector('cx-component-canvas .announcement')!.textContent;
  const connect = async (sourceId: string, targetId: string) => {
    canvas().connectRequested.emit({ sourceId, targetId });
    await settle();
  };

  it.each([
    ['component to the interface', 'cart', 'api'],
    ['interface to the component', 'api', 'cart'],
  ])('asks what a line from the %s is, and adds it in one step', async (_, sourceId, targetId) => {
    const document = await open();
    const before = model(document);

    await connect(sourceId, targetId);
    const options = [...choice()!.querySelectorAll<HTMLButtonElement>('.kind')];
    expect(choice()!.querySelector('h2')!.textContent).toBe('Relation from Cart to Orders API');
    expect(options.map((o) => o.dataset['kind'])).toEqual(['provides', 'requires']);
    expect(globalThis.document.activeElement).toBe(options[0]);
    expect(model(document)).toBe(before);
    await press(options[0]!, 'ArrowDown');
    expect(globalThis.document.activeElement).toBe(options[1]);
    options[1]!.click();
    await settle();

    const added = model(document).relations.at(-1)!;
    expect(added).toMatchObject({ kind: 'requires', from: 'cart', to: 'api' });
    expect(document.injector.get(Selection).ids()).toEqual([added.id]);
    expect(spoken()).toContain('Requires from Cart to Orders API added');
    expect(choice()).toBeNull();
    document.store.undo();
    expect(model(document)).toBe(before);
  });

  it('changes nothing when the choice is left with Escape or Cancel', async () => {
    const document = await open();

    await connect('cart', 'api');
    await press(choice()!.querySelector('.kind')!, 'Escape');
    expect(choice()).toBeNull();
    await connect('cart', 'api');
    await click('cx-relation-choice .cancel');

    expect(choice()).toBeNull();
    expect(document.store.canUndo()).toBe(false);
    expect(spoken()).toContain('No relation added');
  });

  it('adds a dependency without a question, also from and to elements with others inside', async () => {
    const document = await open();
    const before = model(document);

    await connect('shop', 'cart');

    expect(choice()).toBeNull();
    expect(model(document).relations.at(-1)).toMatchObject({
      kind: 'depends-on',
      from: 'shop',
      to: 'cart',
    });
    document.store.undo();
    expect(model(document)).toBe(before);
  });

  it('adds nothing where no relation fits and says why', async () => {
    const document = await open();

    await connect('api', 'api');

    expect(choice()).toBeNull();
    expect(document.store.canUndo()).toBe(false);
    expect(spoken()).toContain('two interfaces cannot be related');
  });

  it('moves an end of a relation in one step, only where its kind allows it', async () => {
    const document = await open();
    const before = model(document);
    const relink = async (id: string, sourceId: string, targetId: string) => {
      canvas().relinked.emit({ id, sourceId, targetId });
      await settle();
    };

    await relink('requires', 'web', 'cart');
    expect(model(document)).toBe(before);
    expect(spoken()).toContain('Requires cannot lead from Web to Cart');

    await relink('requires', 'cart', 'api');
    expect(model(document).relations[1]).toMatchObject({ from: 'cart', to: 'api' });
    document.store.undo();
    expect(model(document)).toBe(before);
  });

  it('explains the three kinds of lines in a legend', async () => {
    await open();

    expect(
      [...element.querySelectorAll('cx-relation-legend li')].map((li) => li.textContent?.trim()),
    ).toEqual(['Provides', 'Requires', 'Dependency']);
  });

  it('shows the name of the diagram or of the selection in the inspector', async () => {
    const document = await open();

    expect(heading()).toEqual(['Diagram', 'Shop']);

    await select(document, 'cart');
    expect(heading()).toEqual(['Component', 'Cart']);

    await select(document, 'cart', 'web');
    expect(heading()).toEqual(['Selection', '2 elements']);
  });

  it('lays out anew and changes the direction', async () => {
    const document = await open();
    canvas().moved.emit([{ id: 'api', position: { x: 900, y: 40 } }]);
    await settle();
    await click('[data-action=layout]');
    await click('[data-layout=anew]');

    expect(model(document).elements.some((e) => e.position)).toBe(false);

    await click('[data-action=layout]');
    await click('[data-direction=left-right]');

    expect(model(document).direction).toBe('left-right');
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

      await doubleClick('depends');
      expect(field()!.value).toBe('reads');
      expect(document.injector.get(Selection).ids()).toEqual(['depends']);
      await type('  holds  ');

      expect(relationOf(document, 'depends').label).toBe('holds');
      expect(field()).toBeNull();
      expect(element.querySelector('.announcement')!.textContent).toBe('Label changed');
      document.store.undo();
      expect(document.store.model()).toBe(before);
    });

    it.each(['Enter', 'F2'])('is edited with %s while only it is selected', async (name) => {
      await selected('depends');

      await key(name);

      expect(field()!.value).toBe('reads');
    });

    it.each(['Enter', 'F2'])('starts with %s on a line that has none', async (name) => {
      const document = await selected('provides');

      await key(name);
      expect(field()!.value).toBe('');
      await type('uses');

      expect(relationOf(document, 'provides').label).toBe('uses');
      document.store.undo();
      expect(relationOf(document, 'provides').label).toBeUndefined();
    });

    it('is removed by an empty field', async () => {
      const document = await selected('depends');

      await key('F2');
      await type('  ');

      expect(relationOf(document, 'depends')).not.toHaveProperty('label');
      expect(element.querySelector('.announcement')!.textContent).toBe('Label removed');
      document.store.undo();
      expect(relationOf(document, 'depends').label).toBe('reads');
    });

    it('stays as it was after Escape, and after Enter without a change', async () => {
      const document = await selected('depends');
      const before = document.store.model();

      await key('Enter');
      await type('other', 'Escape');
      expect(field()).toBeNull();
      await key('Enter');
      await type('reads');

      expect(document.store.model()).toBe(before);
      expect(document.store.canUndo()).toBe(false);
    });

    it('is not edited with several elements selected, or with another one', async () => {
      const document = await selected('depends', 'provides');

      await key('Enter');
      await key('F2');
      expect(field()).toBeNull();

      document.injector.get(Selection).set(['web']);
      await settle();
      await key('Enter');
      expect(field()).toBeNull();
    });

    it.each(['view mode', 'a locked document'])('is not offered in %s', async (state) => {
      const document = await selected('depends');
      if (state === 'view mode') TestBed.inject(ViewMode).toggle();
      else document.store.lock();
      await settle();

      await doubleClick('depends');
      await key('Enter');
      await key('F2');

      expect(field()).toBeNull();
    });
  });
});
