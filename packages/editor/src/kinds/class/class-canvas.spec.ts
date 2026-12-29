import { ApplicationRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { FCanvasComponent, FZoomDirective } from '@foblex/flow';
import {
  changeClass,
  changeRelation,
  classDiagramKind,
  formatAttribute,
  formatMethod,
  parseClassDiagram,
  type ClassDiagram,
} from '@gravionlabs/cartouche-uml';
import { Canvas } from '../../canvas/canvas';
import { CanvasControls } from '../../canvas/canvas-controls';
import { ViewMode } from '../../canvas/view-mode';
import { DocumentRegistry, type OpenDocument } from '../../documents/document-registry';
import { provideEditorKinds } from '../../documents/editor-kind';
import { Selection } from '../../documents/view-state';
import { HOST } from '../../host/host-token';
import { MemoryHost } from '../../host/memory-host';
import { Shell } from '../../shell/shell';
import { classDiagramEditor } from './class-diagram-editor';
import { LEGEND_STORAGE_KEY } from '../relation-legend';
import { MemoryStorage, provideMemoryStorage } from '../../testing/memory-storage';

// jsdom has no ResizeObserver; f-flow uses it to track node sizes.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

const SAMPLE = `kind: class-diagram
version: 1
name: Orders
packages:
  - id: domain
    name: Domain
    layer: model
  - id: other
    name: Other
    position: { x: 2000, y: 0 }
    size: { width: 600, height: 400 }
classes:
  - id: order
    name: Order
    package: domain
    stereotype: entity
    color: blue
    attributes:
      - { visibility: "-", name: total, type: Money }
    methods:
      - { visibility: "+", name: add, params: "line: Line", returns: void }
    notes: [Aggregate root]
  - id: line
    name: Line
    package: domain
    abstract: true
    color: "#8a2be2"
  - id: clock
    name: Clock
relations:
  - id: has
    kind: composition
    from: order
    to: line
    label: lines
    multiplicity: { from: "1", to: "0..*" }
  - id: reads
    kind: dependency
    from: order
    to: clock
`;

describe('class diagram editor', () => {
  let fixture: ComponentFixture<Shell>;
  let element: HTMLElement;
  let registry: DocumentRegistry;

  let storage: MemoryStorage;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideMemoryStorage((storage = new MemoryStorage())),
        { provide: HOST, useValue: new MemoryHost() },
        provideEditorKinds(classDiagramEditor),
      ],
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
  async function open(model: ClassDiagram = parseClassDiagram(SAMPLE)): Promise<OpenDocument> {
    const document = await registry.open(classDiagramEditor, { model, name: 'Orders' });
    await settle();
    await until(() => expect(canvas()['rendered']()).toBe(true));
    await settle();
    return document;
  }
  const canvas = () => fixture.debugElement.query(By.directive(Canvas)).componentInstance as Canvas;
  const model = (document: OpenDocument) => document.store.model() as ClassDiagram;
  const classOf = (document: OpenDocument, id: string) =>
    model(document).classes.find((c) => c.id === id)!;
  const rect = (document: OpenDocument, id: string) =>
    classDiagramKind.layout(model(document)).elements.get(id)!;
  const node = (name: string) =>
    element.querySelector<HTMLElement>(
      `[aria-label*="lass ${name},"], [aria-label$="lass ${name}"]`,
    )!;
  const texts = (parent: Element, selector: string) =>
    [...parent.querySelectorAll(selector)].map((e) => e.textContent?.replace(/\s+/g, ' ').trim());
  const move = async (id: string, x: number, y: number) => {
    canvas().moved.emit([{ id, position: { x, y } }]);
    await settle();
  };
  const press = async (key: string) => {
    element
      .querySelector('f-flow')!
      .dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    await settle();
  };

  it('loads its components only when a document is made', async () => {
    const module = await classDiagramEditor.load();
    const { id, label, filePatterns } = module.kind;
    // What the editor knows before the chunk is loaded says the same as the kind.
    expect(classDiagramEditor).toMatchObject({ id, label, filePatterns });
    expect(classDiagramEditor.importPatterns).toEqual(
      module.kind.importers?.flatMap((importer) => importer.filePatterns),
    );
    expect(id).toBe('class-diagram');
    expect(module.canvas.name).toContain('ClassCanvas');
  });

  it('shows packages as groups and classes as nodes with a drag handle', async () => {
    await open();

    expect(element.querySelectorAll('.f-group')).toHaveLength(2);
    expect(element.querySelectorAll('.f-node')).toHaveLength(3);
    expect(element.querySelectorAll('.f-node.f-drag-handle, .f-node[fdraghandle]')).toHaveLength(3);
    expect(texts(element, '.package-name')).toEqual(['Domain', 'Other']);
    expect(texts(element, '.package-layer')).toEqual(['model']);
    expect(element.querySelector('f-minimap')).not.toBeNull();
    expect(element.querySelector('f-line-alignment')).not.toBeNull();
  });

  it('shows on a card what the SVG shows', async () => {
    await open();
    const order = node('Order');

    expect(texts(order, '.stereotype')).toEqual(['«entity»']);
    expect(texts(order, '.name')).toEqual(['Order']);
    expect(texts(order, '.attributes .visibility')).toEqual(['-']);
    expect(texts(order, '.attributes .visibility + span')).toEqual(['total: Money']);
    expect(texts(order, '.methods .visibility')).toEqual(['+']);
    expect(texts(order, '.methods .visibility + span')).toEqual(['add(line: Line): void']);
    expect(texts(order, '.notes li')).toEqual(['Aggregate root']);
    const accent = (name: string) =>
      node(name).querySelector<HTMLElement>('.class-card')!.style.getPropertyValue('--accent');
    expect(accent('Order')).toBe('var(--h-blue-500)');
    expect(accent('Line')).toBe('#8a2be2');
    expect(accent('Clock')).toBe('var(--h-primary-color)');
    expect(node('Line').querySelector('.name.abstract')).not.toBeNull();
  });

  it('tells the canvas what floats over it, as long as it is there', async () => {
    const document = await open();
    const controls = document.injector.get(CanvasControls);
    const legend = element.querySelector('cx-relation-legend')!;
    const minimap = element.querySelector('f-minimap')!;
    expect([...controls['panels'].keys()]).toEqual(expect.arrayContaining([legend, minimap]));

    document.store.apply((diagram) => ({ ...(diagram as ClassDiagram), relations: [] }));
    await settle();

    expect([...controls['panels'].keys()]).not.toContain(legend);
    fixture.destroy();
    expect([...controls['panels'].keys()]).not.toContain(minimap);
  });

  it('shows the values of an enumeration below the name, without a visibility', async () => {
    const sample = parseClassDiagram(SAMPLE);
    await open({
      ...sample,
      classes: sample.classes.map((c) =>
        c.id === 'order' ? { ...c, stereotype: 'enumeration', values: ['PAID', 'OPEN'] } : c,
      ),
    });
    const order = node('Order');

    expect(texts(order, '.values li')).toEqual(['PAID', 'OPEN']);
    expect(order.querySelector('.values .visibility')).toBeNull();
    expect(order.querySelector('.head + .part')!.classList).toContain('values');
  });

  describe('the legend', () => {
    const details = () => element.querySelector<HTMLDetailsElement>('cx-relation-legend details')!;
    const fold = async () => {
      details().querySelector('summary')!.click();
      await settle();
    };

    afterEach(() => {
      vi.restoreAllMocks();
    });

    it('starts unfolded where it does not make the diagram smaller', async () => {
      await open();

      expect(details().open).toBe(true);
    });

    it('starts folded where unfolded it would make the diagram smaller', async () => {
      const shrinks = vi.spyOn(Canvas.prototype, 'shrinks').mockReturnValue(true);

      await open();

      expect(shrinks).toHaveBeenCalledWith(element.querySelector('cx-relation-legend'));
      expect(details().open).toBe(false);
      expect(storage.read(LEGEND_STORAGE_KEY)).toBeNull();
    });

    it('decides too when it comes with the first relation', async () => {
      const document = await open({ ...parseClassDiagram(SAMPLE), relations: [] });
      vi.spyOn(Canvas.prototype, 'shrinks').mockReturnValue(true);

      document.store.apply(() => parseClassDiagram(SAMPLE));
      await settle();

      await until(() => expect(details().open).toBe(false));
    });

    it('keeps what the user chooses, over what the room says', async () => {
      await open();
      await fold();

      expect(details().open).toBe(false);
      expect(storage.read(LEGEND_STORAGE_KEY)).toBe('folded');

      await fold();

      expect(details().open).toBe(true);
      expect(storage.read(LEGEND_STORAGE_KEY)).toBe('open');
    });

    it.each([
      ['folded', false],
      ['open', true],
    ])('starts as the user left it: %s', async (choice, unfolded) => {
      storage.write(LEGEND_STORAGE_KEY, choice);
      vi.spyOn(Canvas.prototype, 'shrinks').mockReturnValue(unfolded);

      await open();

      expect(details().open).toBe(unfolded);
    });

    it('does not move the diagram when it is folded and unfolded', async () => {
      await open();
      const view = () => inside().transform;
      const inside = () =>
        fixture.debugElement.query(By.directive(FCanvasComponent))
          .componentInstance as FCanvasComponent;
      const before = structuredClone(view());

      await fold();
      await fold();

      expect(view()).toEqual(before);
    });
  });

  it('names every element for screen readers', async () => {
    await open();

    expect(node('Order').getAttribute('aria-label')).toBe('Class Order, entity, in package Domain');
    expect(
      element.querySelector('[aria-label="Abstract class Line, in package Domain"]'),
    ).not.toBeNull();
    expect(element.querySelector('[aria-label="Class Clock"]')).not.toBeNull();
    expect(element.querySelector('.f-group')!.getAttribute('aria-label')).toBe('Package Domain');
    expect(element.querySelector('f-flow')!.getAttribute('aria-label')).toBe('Class diagram');
  });

  it('reaches every class and relation with the arrows', async () => {
    const document = await open();
    const selection = document.injector.get(Selection);

    await press('Home');
    const reached = new Set(selection.ids());
    await press('End');
    for (const id of selection.ids()) reached.add(id);
    for (let i = 0; i < 3; i++) {
      for (const key of ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp']) {
        await press(key);
        for (const id of selection.ids()) reached.add(id);
      }
    }

    expect([...reached].sort()).toEqual(['clock', 'has', 'line', 'order', 'reads']);
  });

  it('reaches every package with the tab key, and deletes it from there', async () => {
    const document = await open();
    const groups = element.querySelectorAll<HTMLElement>('.f-group');
    expect([...groups].map((g) => g.tabIndex)).toEqual([0, 0]);

    groups[1]!.focus();
    await settle();
    expect(document.injector.get(Selection).ids()).toEqual(['other']);
    expect(groups[1]!.classList).toContain('f-selected');
    groups[1]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }));
    await settle();

    expect(model(document).packages.map((p) => p.id)).toEqual(['domain']);
  });

  it('moves a class with the keyboard', async () => {
    const document = await open();
    const { x, y } = rect(document, 'clock');
    document.injector.get(Selection).set(['clock']);
    // Space grabs what f-flow has selected.
    await until(() => expect(node('Clock').classList).toContain('f-selected'));

    // Held: grab, move, and let go to drop.
    await press(' ');
    await press('ArrowRight');
    element.querySelector('f-flow')!.dispatchEvent(new KeyboardEvent('keyup', { key: ' ' }));
    await until(() => expect(classOf(document, 'clock').position).toBeDefined());

    expect(classOf(document, 'clock').position!.x).toBeGreaterThan(x);
    expect(classOf(document, 'clock').position!.y).toBe(y);
  });

  it('selects several and deletes them as one undo step, by key and by toolbar', async () => {
    const document = await open();
    const selection = document.injector.get(Selection);
    const button = () =>
      element.querySelector<HTMLButtonElement>('cx-editor-toolbar [data-action=delete]')!;
    expect(button().getAttribute('aria-disabled')).toBe('true');

    selection.set(['order', 'clock']);
    await settle();
    expect(node('Order').classList).toContain('f-selected');
    expect(node('Clock').classList).toContain('f-selected');
    await press('Delete');
    expect(model(document).classes.map((c) => c.id)).toEqual(['line']);
    expect(selection.ids()).toEqual([]);
    document.store.undo();
    await settle();
    expect(model(document).classes).toHaveLength(3);

    selection.set(['domain']);
    await settle();
    button().click();
    await settle();
    expect(model(document).packages.map((p) => p.id)).toEqual(['other']);
    expect(classOf(document, 'order').package).toBeUndefined();
    expect(model(document).classes).toHaveLength(3);
  });

  it('zooms one step, or fits once, for a key pressed in the canvas', async () => {
    await open();
    const inside = <T>(token: new (...args: never[]) => T): T =>
      fixture.debugElement.query(By.directive(token)).injector.get(token);
    const zoom = inside(FZoomDirective);
    const zoomIn = vi.spyOn(zoom, 'zoomIn').mockImplementation(() => {});
    const zoomOut = vi.spyOn(zoom, 'zoomOut').mockImplementation(() => {});
    const reset = vi.spyOn(zoom, 'reset').mockImplementation(() => {});
    const fit = vi.spyOn(inside(FCanvasComponent), 'fitToScreen').mockImplementation(() => {});

    await press('+');
    expect(zoomIn).toHaveBeenCalledOnce();
    await press('-');
    expect(zoomOut).toHaveBeenCalledOnce();
    await press('0');
    expect(fit).toHaveBeenCalledOnce();
    expect(reset).not.toHaveBeenCalled();
    expect(zoomIn).toHaveBeenCalledOnce();
  });

  it('stores the position of a moved class as one undo step, and nothing else moves', async () => {
    const document = await open();
    const before = model(document);
    const from = rect(document, 'order');
    const others = [rect(document, 'line'), rect(document, 'clock')];

    await move('order', from.x + 4, from.y + 6);

    expect(classOf(document, 'order').position).toEqual({ x: from.x + 4, y: from.y + 6 });
    expect(classOf(document, 'order').package).toBe('domain');
    expect([rect(document, 'line'), rect(document, 'clock')]).toEqual(others);
    document.store.undo();
    expect(document.store.model()).toBe(before);
  });

  it('records nothing for a move to where the element is', async () => {
    const document = await open();
    const { x, y } = rect(document, 'order');

    await move('order', x, y);

    expect(document.store.canUndo()).toBe(false);
  });

  it('sets the package of a class that is dropped into one, in the same undo step', async () => {
    const document = await open();
    const before = model(document);

    await move('clock', 2100, 100);

    expect(classOf(document, 'clock').package).toBe('other');
    expect(node('Clock').getAttribute('aria-label')).toBe('Class Clock, in package Other');
    document.store.undo();
    expect(document.store.model()).toBe(before);
  });

  it('takes a class out of its package when it is dropped outside', async () => {
    const document = await open();

    await move('order', 5000, 5000);

    expect(classOf(document, 'order').package).toBeUndefined();
  });

  it('moves a package with its classes', async () => {
    const document = await open();
    const order = rect(document, 'order');

    canvas().moved.emit([
      { id: 'domain', position: { x: 4000, y: 4000 } },
      { id: 'order', position: { x: 4024, y: 4032 } },
    ]);
    await settle();

    expect(model(document).packages[0]!.position).toEqual({ x: 4000, y: 4000 });
    expect(classOf(document, 'order').package).toBe('domain');
    expect(rect(document, 'order')).not.toEqual(order);
  });

  /**
   * A drag with the mouse, through the events f-flow listens to.
   *
   * f-flow takes a press within 8 px of the end of a line as one on that end, wherever its target
   * is. jsdom gives every element the size zero, so the ends lie around (0, 0), and the start of a
   * line that a drag has moved stays off by that drag until the line is drawn again. The press is
   * far from all of that, so that it does not matter when f-flow draws.
   */
  const drag = async (target: Element, by: { x: number; y: number }) => {
    const from = 500;
    const fire = (on: EventTarget, type: string, x: number, y: number) =>
      on.dispatchEvent(
        new MouseEvent(type, {
          bubbles: true,
          cancelable: true,
          buttons: 1,
          clientX: x,
          clientY: y,
        }),
      );
    fire(target, 'pointerdown', from, from);
    fire(target, 'mousedown', from, from);
    await new Promise((resolve) => setTimeout(resolve, 20));
    // The first move past the threshold starts the drag, the next one drags.
    fire(document, 'mousemove', from + 10, from + 10);
    fire(document, 'mousemove', from + by.x, from + by.y);
    fire(document, 'pointerup', from + by.x, from + by.y);
    await settle();
  };

  it('drags a class out of its package and into another one', async () => {
    const document = await open();
    const { x, y } = rect(document, 'order');

    await drag(node('Order').querySelector('.class-card')!, { x: 2100 - x, y: 100 - y });

    expect(classOf(document, 'order').position).toEqual({ x: 2100, y: 100 });
    expect(classOf(document, 'order').package).toBe('other');
  });

  it('takes the classes along when their package is dragged, also after a drag of one', async () => {
    const document = await open();
    await drag(node('Order').querySelector('.class-card')!, { x: 8, y: 8 });
    const order = rect(document, 'order');
    const line = rect(document, 'line');

    await drag(element.querySelector('.f-group .package-head')!, { x: 400, y: 800 });

    expect(classOf(document, 'order').position).toEqual({ x: order.x + 400, y: order.y + 800 });
    expect(classOf(document, 'line').position).toEqual({ x: line.x + 400, y: line.y + 800 });
    expect(classOf(document, 'order').package).toBe('domain');
  });

  describe('with packages in packages', () => {
    const NESTED = `kind: class-diagram
version: 1
name: Shop
packages:
  - { id: orders, name: Orders, parent: domain }
  - { id: domain, name: Domain }
classes:
  - { id: order, name: Order, package: orders }
  - { id: item, name: Item, package: domain }
  - { id: clock, name: Clock }
`;
    const group = (name: string) =>
      [...element.querySelectorAll<HTMLElement>('.f-group')].find((g) =>
        g.getAttribute('aria-label')!.startsWith(`Package ${name}`),
      )!;

    it('draws the outer one first and says where the inner one lies', async () => {
      const document = await open(parseClassDiagram(NESTED));

      expect(
        [...element.querySelectorAll('.f-group')].map((g) => g.getAttribute('aria-label')),
      ).toEqual(['Package Domain', 'Package Orders, in package Domain']);
      const [outer, inner] = [rect(document, 'domain'), rect(document, 'orders')];
      expect(inner.x).toBeGreaterThan(outer.x);
      expect(inner.x + inner.width).toBeLessThan(outer.x + outer.width);
    });

    it.each(['drag', 'keyboard'])(
      'moves all that lies in the outer one as one step of undo, by %s, and saves it',
      async (by) => {
        const document = await open(parseClassDiagram(NESTED));
        const before = model(document);
        const ids = ['domain', 'orders', 'order', 'item'];
        const places = ids.map((id) => rect(document, id));
        const clock = rect(document, 'clock');

        if (by === 'drag') {
          await drag(group('Domain').querySelector('.package-head')!, { x: 0, y: 400 });
        } else {
          group('Domain').focus();
          await settle();
          await press(' ');
          await press('ArrowDown');
          element.querySelector('f-flow')!.dispatchEvent(new KeyboardEvent('keyup', { key: ' ' }));
          await settle();
        }

        const down = rect(document, 'domain').y - places[0]!.y;
        expect(down).toBeGreaterThan(0);
        expect(ids.map((id) => rect(document, id))).toEqual(
          places.map((place) => ({ ...place, y: place.y + down })),
        );
        expect(rect(document, 'clock')).toEqual(clock);
        const saved = classDiagramKind.parse(classDiagramKind.serialize(model(document))).model;
        expect(saved.packages.map(({ parent }) => parent)).toEqual(['domain', undefined]);
        expect(classDiagramKind.layout(saved).elements).toEqual(
          classDiagramKind.layout(model(document)).elements,
        );

        document.store.undo();
        expect(model(document)).toEqual(before);
      },
    );
  });

  it('moves the classes of a package that is moved with the keyboard', async () => {
    const document = await open();
    const domain = rect(document, 'domain');
    const order = rect(document, 'order');
    element.querySelector<HTMLElement>('.f-group')!.focus();
    await settle();

    await press(' ');
    await press('ArrowDown');
    element.querySelector('f-flow')!.dispatchEvent(new KeyboardEvent('keyup', { key: ' ' }));
    await settle();

    const by = rect(document, 'domain').y - domain.y;
    expect(by).toBeGreaterThan(0);
    expect(rect(document, 'order')).toEqual({ ...order, y: order.y + by });
    expect(classOf(document, 'order').package).toBe('domain');
  });

  it('shows a line break of a text as a row of its own, as the SVG does', async () => {
    await open(
      parseClassDiagram(SAMPLE.replace('[Aggregate root]', '["Aggregate root\\nsecond line"]')),
    );
    const note = node('Order').querySelector('.notes li')!;

    expect(note.textContent).toBe('Aggregate root\nsecond line');
    expect(getComputedStyle(note).whiteSpace).toBe('pre');
  });

  it('offers the first class in an empty diagram', async () => {
    await registry.create(classDiagramEditor);
    await settle();
    const document = registry.active()!;
    expect(element.querySelector('f-minimap')).toBeNull();

    element.querySelector<HTMLButtonElement>('.empty-diagram button')!.click();
    await settle();

    expect(model(document).classes.map((c) => c.name)).toEqual(['Class']);
    expect(element.querySelector('.empty-diagram')).toBeNull();
    expect(element.querySelectorAll('.f-node')).toHaveLength(1);
    expect(document.injector.get(Selection).ids()).toEqual([model(document).classes[0]!.id]);
    document.store.undo();
    await settle();
    expect(element.querySelector('.empty-diagram')).not.toBeNull();
  });

  const connection = (id: string) =>
    element.querySelector<HTMLElement>(`f-connection[id="${id}"]`)!;
  const choice = () => element.querySelector('cx-relation-choice dialog');
  const connect = async (sourceId: string, targetId: string) => {
    canvas().connectRequested.emit({ sourceId, targetId });
    await settle();
  };

  it('draws the relations with the ends, dashes, labels and multiplicities of the SVG', async () => {
    await open();
    // f-flow copies each end into the definitions of the line.
    const markers = (id: string) => [
      ...new Set(
        [...connection(id).querySelectorAll('[data-marker]')].map((m) =>
          m.getAttribute('data-marker'),
        ),
      ),
    ];

    expect(element.querySelectorAll('f-connection')).toHaveLength(2);
    expect(markers('has')).toEqual(['diamond-filled']);
    expect(markers('reads')).toEqual(['arrow']);
    expect(connection('has').classList).not.toContain('cx-dashed');
    expect(connection('reads').classList).toContain('cx-dashed');
    expect(texts(connection('has'), '.cx-line-text').sort()).toEqual(['0..*', '1', 'lines']);
    expect(connection('has').getAttribute('aria-label')).toBe(
      'Composition from Order to Line, from 1, to 0..*, lines',
    );
  });

  it('draws the heads of a navigable association and says the direction', async () => {
    const sample = parseClassDiagram(SAMPLE);
    const relation = {
      id: 'knows',
      kind: 'association',
      from: 'order',
      to: 'clock',
    } as const;
    const ends = () => [
      ...new Set(
        [...connection('knows').querySelectorAll('[data-marker]')].map((m) =>
          m.getAttribute('data-marker'),
        ),
      ),
    ];
    const opened = await open({ ...sample, relations: [{ ...relation, navigable: 'both' }] });
    const label = () => connection('knows').getAttribute('aria-label');

    expect(ends()).toHaveLength(2);
    expect(ends()).toEqual(expect.arrayContaining(['arrow', 'arrow-start']));
    expect(label()).toBe('Association from Order to Clock, navigable both ways');

    for (const [navigable, head, to] of [
      ['to', 'arrow', 'Clock'],
      ['from', 'arrow-start', 'Order'],
    ] as const) {
      opened.store.apply((model) => changeRelation(model as ClassDiagram, 'knows', { navigable }));
      await settle();
      expect(ends()).toEqual([head]);
      expect(label()).toBe(`Association from Order to Clock, navigable to ${to}`);
    }
  });

  it('explains the six kinds of relations in a legend', async () => {
    await open();

    expect(texts(element, 'cx-relation-legend li')).toEqual([
      'Association',
      'Dependency',
      'Inheritance',
      'Aggregation',
      'Composition',
      'Realization',
    ]);
  });

  it('asks for the kind of a drawn line, association first, and creates it in one undo step', async () => {
    const document = await open();
    const before = model(document);

    await connect('line', 'clock');
    const options = [...choice()!.querySelectorAll<HTMLButtonElement>('.kind')];
    expect(choice()!.querySelector('h2')!.textContent).toBe('Relation from Line to Clock');
    expect(options.map((o) => o.dataset['kind'])[0]).toBe('association');
    expect(globalThis.document.activeElement).toBe(options[0]);
    expect(model(document)).toBe(before);
    options[0]!.click();
    await settle();

    const added = model(document).relations.at(-1)!;
    expect(added).toMatchObject({ kind: 'association', from: 'line', to: 'clock' });
    expect(document.injector.get(Selection).ids()).toEqual([added.id]);
    expect(choice()).toBeNull();
    document.store.undo();
    expect(document.store.model()).toBe(before);
  });

  it('moves through the kinds with the arrows', async () => {
    const document = await open();
    await connect('line', 'clock');
    const press = (key: string) =>
      globalThis.document.activeElement!.dispatchEvent(
        new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
      );

    press('ArrowDown');
    (globalThis.document.activeElement as HTMLButtonElement).click();
    await settle();

    expect(model(document).relations.at(-1)!.kind).toBe('dependency');
  });

  it('creates nothing when the choice is left with Escape or Cancel', async () => {
    const document = await open();

    await connect('line', 'clock');
    choice()!
      .querySelector('.kind')!
      .dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
      );
    await settle();
    expect(choice()).toBeNull();

    await connect('line', 'clock');
    choice()!.querySelector<HTMLButtonElement>('.cancel')!.click();
    await settle();
    expect(choice()).toBeNull();
    expect(document.store.canUndo()).toBe(false);
  });

  it('offers the choice for a line drawn with the keyboard from a class', async () => {
    const document = await open();
    expect(node('Line').querySelector('.cx-dot')).not.toBeNull();
    document.injector.get(Selection).set(['line']);
    await settle();

    await press('c');
    await press('Enter');

    expect(choice()).not.toBeNull();
    expect(document.store.canUndo()).toBe(false);
  });

  it('selects a relation and deletes it', async () => {
    const document = await open();
    const selection = document.injector.get(Selection);

    selection.set(['reads']);
    await settle();
    expect(connection('reads').classList).toContain('f-selected');
    await press('Delete');

    expect(model(document).relations.map((r) => r.id)).toEqual(['has']);
    expect(model(document).classes).toHaveLength(3);
    document.store.undo();
    expect(model(document).relations).toHaveLength(2);
  });

  it('moves an end of a relation to another class as one undo step', async () => {
    const document = await open();
    const before = model(document);

    canvas().relinked.emit({ id: 'reads', sourceId: 'order', targetId: 'line' });
    await settle();

    expect(model(document).relations[1]).toMatchObject({ from: 'order', to: 'line' });
    document.store.undo();
    expect(document.store.model()).toBe(before);
  });

  describe('the label of a relation', () => {
    const field = () => element.querySelector<HTMLTextAreaElement>('textarea[aria-label="Label"]');
    const labelOf = (document: OpenDocument, id: string) =>
      model(document).relations.find((r) => r.id === id)!.label;
    const labelText = () => connection('has').querySelectorAll<HTMLElement>('.cx-line-text');
    const doubleClick = async (text: string) => {
      [...labelText()]
        .find((e) => e.textContent === text)!
        .dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));
      await settle();
    };
    const type = async (value: string, key = 'Enter') => {
      field()!.value = value;
      field()!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      await settle();
    };
    async function selected(...ids: string[]): Promise<OpenDocument> {
      const document = await open();
      document.injector.get(Selection).set(ids);
      await settle();
      return document;
    }

    it('is edited in place after a double click, as one undo step', async () => {
      const document = await open();
      const before = model(document);

      await doubleClick('lines');
      expect(field()!.value).toBe('lines');
      expect(document.injector.get(Selection).ids()).toEqual(['has']);
      expect([...labelText()].map((e) => e.textContent)).toEqual(['1', '0..*']);
      await type('  holds  ');

      expect(labelOf(document, 'has')).toBe('holds');
      expect(field()).toBeNull();
      expect(element.querySelector('.announcement')!.textContent).toBe('Label changed');
      document.store.undo();
      expect(document.store.model()).toBe(before);
    });

    it.each(['Enter', 'F2'])(
      'is edited with %s while only the relation is selected',
      async (key) => {
        await selected('has');

        await press(key);

        expect(field()!.value).toBe('lines');
      },
    );

    it('starts on a relation that has none', async () => {
      const document = await selected('reads');

      await press('Enter');
      expect(field()!.value).toBe('');
      await type('tells the time');

      expect(labelOf(document, 'reads')).toBe('tells the time');
      document.store.undo();
      expect(labelOf(document, 'reads')).toBeUndefined();
    });

    it('is removed by an empty field', async () => {
      const document = await selected('has');

      await press('F2');
      await type('  ');

      expect(model(document).relations[0]).not.toHaveProperty('label');
      expect(element.querySelector('.announcement')!.textContent).toBe('Label removed');
      document.store.undo();
      expect(labelOf(document, 'has')).toBe('lines');
    });

    it('stays as it was after Escape, and after Enter without a change', async () => {
      const document = await selected('has');
      const before = document.store.model();

      await press('Enter');
      await type('other', 'Escape');
      expect(field()).toBeNull();
      await press('Enter');
      await type('lines');

      expect(document.store.model()).toBe(before);
      expect(document.store.canUndo()).toBe(false);
    });

    it('is kept when the field is left', async () => {
      const document = await selected('has');

      await press('Enter');
      field()!.value = 'holds';
      field()!.dispatchEvent(new FocusEvent('blur'));
      await settle();

      expect(labelOf(document, 'has')).toBe('holds');
    });

    it('has no field after undo when the relation was deleted while it was edited', async () => {
      const document = await selected('has');
      await press('Enter');
      expect(field()).not.toBeNull();

      document.store.apply((m) => ({
        ...(m as ClassDiagram),
        relations: (m as ClassDiagram).relations.filter((r) => r.id !== 'has'),
      }));
      await settle();
      document.store.undo();
      await settle();

      expect(field()).toBeNull();
      expect([...labelText()].map((e) => e.textContent)).toContain('lines');
    });

    it('is not edited with several elements selected, or with another one', async () => {
      const document = await selected('has', 'reads');

      await press('Enter');
      await press('F2');
      expect(field()).toBeNull();

      document.injector.get(Selection).set(['clock']);
      await settle();
      await press('Enter');
      expect(field()).toBeNull();
    });

    it.each(['Enter', 'F2'])('leaves %s alone for a relation with no line', async (key) => {
      const document = await open(parseClassDiagram(SAMPLE.replace('to: clock', 'to: gone')));
      document.injector.get(Selection).set(['reads']);
      await settle();

      await press(key);

      expect(field()).toBeNull();
    });

    it('leaves Enter to a button', async () => {
      await selected('has');
      const button = document.createElement('button');
      element.querySelector('cx-canvas')!.append(button);

      button.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
      );
      await settle();

      expect(field()).toBeNull();
      button.remove();
    });

    it('has no field for the multiplicities', async () => {
      await open();

      await doubleClick('0..*');

      expect(element.querySelector('textarea')).toBeNull();
    });

    it.each(['view mode', 'a locked document'])('is not offered in %s', async (state) => {
      const document = await selected('has');
      if (state === 'view mode') TestBed.inject(ViewMode).toggle();
      else document.store.lock();
      await settle();

      await doubleClick('lines');
      await press('Enter');
      await press('F2');

      expect(field()).toBeNull();
    });

    it('closes when the document gets locked', async () => {
      const document = await selected('has');
      await press('Enter');

      document.store.lock();
      await settle();

      expect(field()).toBeNull();
    });
  });

  it('marks a relation the document has a finding about', async () => {
    await open(
      parseClassDiagram(`${SAMPLE}  - id: self
    kind: inheritance
    from: clock
    to: clock
`),
    );

    expect(connection('self').getAttribute('data-severity')).toBe('error');
    expect(connection('self').getAttribute('aria-label')).toMatch(
      /^Inheritance from Clock to Clock, .+/,
    );
    expect(connection('has').getAttribute('data-severity')).toBeNull();
  });

  describe('the bar of a selected class', () => {
    let document_: OpenDocument;

    beforeEach(async () => {
      document_ = await open();
      await select('order');
    });

    const select = async (...ids: string[]) => {
      document_.injector.get(Selection).set(ids);
      await settle();
    };
    const order = () => classOf(document_, 'order');
    const bar = () => element.querySelector<HTMLElement>('cx-member-bar');
    const buttons = () => [...bar()!.querySelectorAll('button')].map((b) => b.textContent!.trim());
    const click = async (button: string) => {
      const found = [...bar()!.querySelectorAll('button')].find(
        (b) => b.textContent!.trim() === button,
      )!;
      // As a mouse does it; the keyboard has a `detail` of 0.
      found.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
      await settle();
    };
    const field = () => element.querySelector<HTMLTextAreaElement>('textarea.add')!;
    const key = async (name: string, value?: string) => {
      if (value !== undefined) field().value = value;
      field().dispatchEvent(
        new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }),
      );
      await settle();
    };
    const said = () => element.querySelector('cx-class-canvas [role=status]')!.textContent?.trim();

    it('offers what can be added, to one selected class in an unlocked document only', async () => {
      expect(element.querySelectorAll('cx-member-bar')).toHaveLength(1);
      expect(bar()!.getAttribute('aria-label')).toBe('Add to Order');
      expect(buttons()).toEqual(['Attribute', 'Method', 'More']);
      await click('More');
      // It has a stereotype and is no enumeration.
      expect(buttons()).toEqual(['Attribute', 'Method', 'More', 'Note']);

      await select('clock');
      await click('More');
      expect(buttons()).toEqual(['Attribute', 'Method', 'More', 'Note', 'Stereotype']);

      for (const ids of [[], ['has'], ['domain'], ['order', 'line']]) {
        await select(...ids);
        expect(bar()).toBeNull();
      }
      await select('order');
      const unlock = document_.store.lock();
      await settle();
      expect(bar()).toBeNull();
      unlock();
      await settle();
      expect(bar()).not.toBeNull();
    });

    it('is hidden in view mode', async () => {
      TestBed.inject(ViewMode).toggle();
      await settle();
      expect(bar()).toBeNull();

      TestBed.inject(ViewMode).toggle();
      await settle();
      expect(bar()).not.toBeNull();
    });

    it('offers a value to an enumeration, and adds it to a part that was empty', async () => {
      document_.store.apply((m) => changeClass(m as ClassDiagram, 'clock', { stereotype: 'enum' }));
      await select('clock');
      await click('More');
      expect(buttons()).toEqual(['Attribute', 'Method', 'More', 'Note', 'Value']);

      await click('Value');
      expect(field().getAttribute('aria-label')).toBe('New value');
      expect(field().closest('ul')!.classList).toContain('values');
      await key('Enter', 'NOON');

      expect(classOf(document_, 'clock').values).toEqual(['NOON']);
      expect(said()).toBe('Value NOON added to Clock');
      expect(field().value).toBe('');
    });

    it('adds a note and a stereotype, the latter only once', async () => {
      await select('clock');
      await click('More');
      await click('Stereotype');
      await key('Enter', 'service');

      expect(classOf(document_, 'clock').stereotype).toBe('service');
      expect(field()).toBeNull();

      await click('More');
      await click('Note');
      await key('Enter', 'Ticks');
      expect(classOf(document_, 'clock').notes).toEqual(['Ticks']);
      expect(field().getAttribute('aria-label')).toBe('New note');
    });

    it('adds attributes in a row, each as one undo step, and ends on an empty line', async () => {
      const before = model(document_);
      await click('Attribute');
      expect(field().placeholder).toBe('+name: Type');
      // The empty field is no part of the document.
      expect(model(document_)).toBe(before);
      expect(document_.store.canUndo()).toBe(false);

      await key('Enter', 'id: string');
      const first = model(document_);
      await key('Enter', '-paid: boolean');
      expect(order().attributes.map(formatAttribute)).toEqual([
        '-total: Money',
        '+id: string',
        '-paid: boolean',
      ]);
      expect(said()).toBe('Attribute paid added to Order');

      await key('Enter', '');
      expect(field()).toBeNull();
      document_.store.undo();
      expect(model(document_)).toBe(first);
      document_.store.undo();
      expect(model(document_)).toBe(before);
    });

    it('goes on with methods after a line with parentheses in an attribute field', async () => {
      await click('Attribute');
      await key('Enter', 'pay(amount: Money): void');

      expect(order().methods.map(formatMethod)).toContain('+pay(amount: Money): void');
      expect(field().closest('ul')!.classList).toContain('methods');
      expect(field().placeholder).toBe('+name(param: Type): Type');
      expect(field().value).toBe('');
    });

    it('drops the typed text on Escape, and keeps what can be read when left', async () => {
      const before = model(document_);
      await click('Method');
      await key('Escape', 'a(): void');
      expect(field()).toBeNull();
      expect(model(document_)).toBe(before);

      await click('Method');
      field().value = 'no method';
      field().dispatchEvent(new FocusEvent('blur'));
      await settle();
      expect(field()).toBeNull();
      expect(model(document_)).toBe(before);

      await click('Method');
      field().value = 'b(): void';
      field().dispatchEvent(new FocusEvent('blur'));
      await settle();
      expect(field()).toBeNull();
      expect(order().methods.at(-1)!.name).toBe('b');
    });

    it('keeps the field open on a line that cannot be read, and says why there', async () => {
      await click('Attribute');
      await key('Enter', 'no member');

      expect(field().value).toBe('no member');
      const error = element.querySelector('cx-class-canvas .line-error')!;
      expect(field().getAttribute('aria-describedby')).toBe(error.id);
    });

    it('takes the line of the open field before it opens another one', async () => {
      await click('Attribute');
      field().value = 'id: string';
      await click('Method');

      expect(order().attributes.at(-1)!.name).toBe('id');
      expect(field().closest('ul')!.classList).toContain('methods');
      expect(element.querySelectorAll('textarea.add')).toHaveLength(1);
    });

    it('tries the typed line without adding it, and takes it when saved', async () => {
      const before = model(document_);
      await click('Attribute');
      field().value = 'id: string';
      const tried = document_.store.preview(() => {
        field().dispatchEvent(new Event(field().dataset['preview']!));
      }) as ClassDiagram;
      expect(tried.classes[0]!.attributes).toHaveLength(2);
      expect(model(document_)).toBe(before);

      field().dispatchEvent(
        new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true }),
      );
      expect(order().attributes.at(-1)!.name).toBe('id');
    });

    it('is gone while the pointer drags, and keeps the size of the card', async () => {
      const before = rect(document_, 'order');
      const card = node('Order').querySelector('.class-card')!;
      expect(card.contains(bar())).toBe(false);
      node('Order').dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
      document.dispatchEvent(new MouseEvent('pointermove', { clientX: 40 }));
      await settle();
      expect(bar()).toBeNull();

      document.dispatchEvent(new MouseEvent('pointerup', { clientX: 40 }));
      await settle();
      expect(bar()).not.toBeNull();
      expect(rect(document_, 'order')).toEqual(before);
    });
  });

  describe('a line of a card', () => {
    let document_: OpenDocument;

    beforeEach(async () => {
      const sample = parseClassDiagram(SAMPLE);
      document_ = await open({
        ...sample,
        classes: sample.classes.map((c) => (c.id === 'order' ? { ...c, values: ['PAID'] } : c)),
      });
    });

    const order = () => classOf(document_, 'order');
    const field = () => element.querySelector<HTMLTextAreaElement>('textarea.rename')!;
    const lineOf = (selector: string) => node('Order').querySelector(selector)!;
    const doubleClick = async (selector: string, init: MouseEventInit = {}) => {
      lineOf(selector).dispatchEvent(
        new MouseEvent('dblclick', { bubbles: true, cancelable: true, ...init }),
      );
      await settle();
    };
    const key = async (name: string, init: KeyboardEventInit = {}) => {
      const event = new KeyboardEvent('keydown', {
        key: name,
        bubbles: true,
        cancelable: true,
        ...init,
      });
      field().dispatchEvent(event);
      await settle();
    };
    const type = async (text: string, name = 'Enter') => {
      field().value = text;
      await key(name);
    };
    const leave = async (text: string) => {
      field().value = text;
      field().blur();
      await settle();
    };
    const said = () => element.querySelector('cx-class-canvas [role=status]')!.textContent?.trim();

    const LINES = [
      ['Stereotype', '.stereotype', 'entity', 'service', () => order().stereotype],
      ['Value', '.values li', 'PAID', 'OPEN', () => order().values?.[0]],
      [
        'Attribute',
        '.attributes li',
        '-total: Money',
        '#sum: Cash',
        () => order().attributes[0] && formatAttribute(order().attributes[0]!),
      ],
      [
        'Method',
        '.methods li',
        '+add(line: Line): void',
        '-put(line: Line): boolean',
        () => order().methods[0] && formatMethod(order().methods[0]!),
      ],
      ['Note', '.notes li', 'Aggregate root', 'Root', () => order().notes?.[0]],
    ] as const;

    it.each(LINES)(
      'changes a %s with a double click, as one undo step',
      async (label, selector, before, after, read) => {
        const start = model(document_);

        await doubleClick(selector);

        expect(field().getAttribute('aria-label')).toBe(label);
        expect(field().value).toBe(before);
        expect(document.activeElement).toBe(field());
        expect([field().selectionStart, field().selectionEnd]).toEqual([0, before.length]);
        expect(document_.injector.get(Selection).ids()).toEqual(['order']);
        await type(after);

        expect(field()).toBeNull();
        expect(read()).toBe(after);
        expect(said()).toBe(`${label} changed`);
        document_.store.undo();
        expect(model(document_)).toBe(start);
        expect(document_.store.canUndo()).toBe(false);
      },
    );

    it.each(LINES)(
      'keeps a %s with Escape or an unchanged text, and takes it on leaving',
      async (_label, selector, before, after, read) => {
        const start = model(document_);

        await doubleClick(selector);
        await type(after, 'Escape');
        await doubleClick(selector);
        await type(before);
        await doubleClick(selector);
        await leave(before);

        expect(field()).toBeNull();
        expect(model(document_)).toBe(start);
        expect(document_.store.canUndo()).toBe(false);

        await doubleClick(selector);
        await leave(after);

        expect(read()).toBe(after);
        document_.store.undo();
        expect(model(document_)).toBe(start);
      },
    );

    it.each(LINES)('removes a %s that is emptied', async (label, selector) => {
      const start = model(document_);

      await doubleClick(selector);
      await type('  ');

      expect(node('Order').querySelector(selector)).toBeNull();
      expect(said()).toBe(`${label} removed`);
      document_.store.undo();
      expect(model(document_)).toBe(start);
    });

    it('keeps the field open on a member that cannot be read, and says why there', async () => {
      const start = model(document_);
      await doubleClick('.attributes li');

      await type('total Money');

      const error = element.querySelector('.line-error')!;
      expect(error.textContent).toContain('A name has no spaces');
      expect(error.getAttribute('role')).toBe('alert');
      expect(field().getAttribute('aria-invalid')).toBe('true');
      expect(field().getAttribute('aria-describedby')).toBe(error.id);
      expect(field().value).toBe('total Money');
      expect(model(document_)).toBe(start);

      await leave('total Money');

      expect(field()).toBeNull();
      expect(model(document_)).toBe(start);
    });

    it('moves a member to the other list when its line says so', async () => {
      await doubleClick('.attributes li');
      await type('-total(): Money');

      expect(order().attributes).toEqual([]);
      expect(order().methods.map(formatMethod)).toEqual([
        '+add(line: Line): void',
        '-total(): Money',
      ]);

      await doubleClick('.methods li');
      await type('+add: Line');

      expect(order().attributes.map(formatAttribute)).toEqual(['+add: Line']);
      expect(order().methods.map(formatMethod)).toEqual(['-total(): Money']);
    });

    it('shows static and abstract members by their style, with the words in the line', async () => {
      await doubleClick('.methods li');
      await type('+static abstract add(line: Line): void');
      await doubleClick('.attributes li');
      await type('-static total: Money');

      expect(node('Order').querySelector('.methods li.static.abstract')).not.toBeNull();
      expect(node('Order').querySelector('.attributes li.static')).not.toBeNull();
      expect(texts(node('Order'), '.methods .visibility + span')).toEqual([
        'add(line: Line): void',
      ]);
      await doubleClick('.methods li');
      expect(field().value).toBe('+static abstract add(line: Line): void');
      await type('+add(line: Line): void');
      expect(node('Order').querySelector('.methods li.static')).toBeNull();
      expect(node('Order').querySelector('.methods li.abstract')).toBeNull();
    });

    it('keeps the line breaks of a note, and breaks a line with Shift+Enter', async () => {
      document_.store.apply((diagram) =>
        changeClass(diagram as ClassDiagram, 'order', { notes: ['one\ntwo'] }),
      );
      await settle();
      const start = model(document_);

      await doubleClick('.notes li');
      expect(field().rows).toBe(2);
      await key('Enter', { shiftKey: true });
      expect(field()).not.toBeNull();
      await key('Enter');

      expect(model(document_)).toBe(start);
    });

    it('takes the typed line when the document is saved while the field is open', async () => {
      await doubleClick('.attributes li');

      field().value = 'sum: Cash';
      await key('s', { ctrlKey: true });

      expect(order().attributes.map(formatAttribute)).toEqual(['+sum: Cash']);
    });

    it('tries the typed line without closing the field or changing the document', async () => {
      const start = model(document_);
      await doubleClick('.attributes li');
      const tried = (text: string) =>
        document_.store.preview(() => {
          field().value = text;
          field().dispatchEvent(new Event(field().dataset['preview']!));
        }) as ClassDiagram;

      expect(tried('sum: Cash').classes[0]!.attributes[0]!.name).toBe('sum');
      expect(tried('not read').classes).toBe(start.classes);
      await settle();

      expect(model(document_)).toBe(start);
      expect(field()).not.toBeNull();
      expect(element.querySelector('.line-error')).toBeNull();
    });

    it('leaves the cards where they are while a field is open', async () => {
      const places = () =>
        [...element.querySelectorAll<HTMLElement>('.f-node, .f-group')].map(
          (card) => card.style.transform + card.style.width + card.style.height,
        );
      const before = places();

      await doubleClick('.attributes li');

      expect(places()).toEqual(before);
    });

    it('closes the field when its line is changed from elsewhere', async () => {
      await doubleClick('.attributes li');

      document_.store.takeOver(
        changeClass(model(document_), 'order', {
          attributes: [{ visibility: '+', name: 'other', type: '' }],
        }),
      );
      await settle();

      expect(field()).toBeNull();
      expect(order().attributes.map(formatAttribute)).toEqual(['+other']);
    });

    it('opens no field after a drag, with a modifier or in a locked document', async () => {
      const press = (far: number) => {
        lineOf('.attributes li').dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
        document.dispatchEvent(new MouseEvent('pointerup', { clientX: far }));
      };
      press(40);
      await doubleClick('.attributes li');
      expect(field()).toBeNull();

      press(0);
      press(0);
      await doubleClick('.attributes li', { ctrlKey: true });
      expect(field()).toBeNull();

      const unlock = document_.store.lock();
      for (const [, selector] of LINES) await doubleClick(selector);
      expect(field()).toBeNull();

      unlock();
      await doubleClick('.attributes li');
      expect(field()).not.toBeNull();
    });
  });
});

describe('class diagram context menu', () => {
  let fixture: ComponentFixture<Shell>;
  let element: HTMLElement;
  let registry: DocumentRegistry;
  let host: MemoryHost;
  let diagram: OpenDocument;

  const until = (check: () => void) => vi.waitFor(check, { timeout: 4000 });
  const model = () => diagram.store.model() as ClassDiagram;
  const selection = () => diagram.injector.get(Selection);
  const canvas = () => fixture.debugElement.query(By.directive(Canvas)).componentInstance as Canvas;

  beforeEach(async () => {
    host = new MemoryHost();
    TestBed.configureTestingModule({
      providers: [{ provide: HOST, useValue: host }, provideEditorKinds(classDiagramEditor)],
    });
    registry = TestBed.inject(DocumentRegistry);
    fixture = TestBed.createComponent(Shell);
    element = fixture.nativeElement;
    document.body.append(element);
    diagram = await registry.open(classDiagramEditor, {
      model: parseClassDiagram(SAMPLE),
      name: 'Orders',
    });
    await until(() => {
      if (!canvas()['rendered']()) throw new Error('not drawn yet');
    });
  });

  afterEach(() => {
    fixture.destroy();
    element.remove();
    clipboard(undefined);
  });

  /** The clipboard of the browser, with the permission to read it in this state. */
  function clipboard(state: PermissionState | undefined, text = ''): void {
    Object.defineProperty(navigator, 'permissions', {
      configurable: true,
      value: state && { query: async () => ({ state }) },
    });
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: state && { readText: async () => text },
    });
  }

  const entries = () => [...document.querySelectorAll<HTMLElement>('.hx-menu-item')];
  const labels = () => entries().map((item) => item.textContent!.trim());
  const disabled = () =>
    entries()
      .filter((item) => item.getAttribute('aria-disabled') === 'true')
      .map((item) => item.textContent!.trim());
  const choose = async (label: string) => {
    entries()
      .find((item) => item.textContent!.trim() === label)!
      .click();
    await until(() => expect(entries()).toEqual([]));
  };
  const rightClick = async (selector: string) => {
    element
      .querySelector(selector)!
      .dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    await until(() => expect(entries()).not.toEqual([]));
  };
  const onClass = (id: string) => rightClick(`cx-class-canvas [data-cx-id="${id}"]`);
  const onCanvas = () => rightClick('cx-class-canvas f-flow');

  const ELEMENT = [
    'Rename',
    'Cut',
    'Copy',
    'Duplicate',
    'Delete',
    'Zoom to selection',
    'Copy picture',
  ];
  const CANVAS = ['Add class', 'Add package', 'Select all', 'Fit', 'Copy picture'];

  it('offers what can be done with an element', async () => {
    await onClass('clock');

    expect(labels()).toEqual(ELEMENT);
    expect(selection().ids()).toEqual(['clock']);
  });

  it('disables what cannot act on a relation', async () => {
    selection().set(['has']);
    element
      .querySelector('cx-class-canvas f-flow')!
      .dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ContextMenu', bubbles: true, cancelable: true }),
      );
    await until(() => expect(entries()).not.toEqual([]));

    expect(disabled()).toEqual(['Rename', 'Cut', 'Copy', 'Duplicate']);
  });

  it('renames on the canvas', async () => {
    await onClass('clock');
    await choose('Rename');

    await until(() =>
      expect((document.activeElement as HTMLInputElement | null)?.value).toBe('Clock'),
    );
  });

  it('copies, cuts, duplicates and deletes', async () => {
    const copy = vi.spyOn(host, 'copy');
    await onClass('clock');
    await choose('Copy');
    expect(copy).toHaveBeenLastCalledWith({ text: expect.stringContaining('name: Clock') });

    await onClass('clock');
    await choose('Duplicate');
    await until(() => expect(model().classes).toHaveLength(4));

    await onClass('clock');
    await choose('Cut');
    await until(() => expect(model().classes).toHaveLength(3));

    await onClass('line');
    await choose('Delete');
    await until(() => expect(model().classes.map((c) => c.id)).not.toContain('line'));
    await until(() => expect(document.activeElement?.tagName).toBe('F-FLOW'));
  });

  it('keeps what it could not copy', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const copy = vi.spyOn(host, 'copy').mockRejectedValue(new Error('denied'));
    await onClass('clock');
    await choose('Cut');

    await until(() => expect(copy).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(model().classes).toHaveLength(3);
    vi.restoreAllMocks();
  });

  it('offers on the empty canvas what adds, and no Paste without the permission', async () => {
    clipboard('prompt', 'text');
    await onCanvas();

    expect(labels()).toEqual(CANVAS);
    await choose('Select all');
    expect(selection().ids()).toEqual(
      expect.arrayContaining(['order', 'line', 'clock', 'domain', 'other']),
    );
  });

  it('pastes where the clipboard can be read without a question', async () => {
    clipboard(
      'granted',
      'kind: class-diagram\nversion: 1\nname: X\nclasses:\n  - { id: tax, name: Tax }\n',
    );
    await onCanvas();
    expect(labels()).toContain('Paste');
    await choose('Paste');

    await until(() => expect(model().classes.map((c) => c.name)).toContain('Tax'));
  });

  it('disables Paste for an empty clipboard', async () => {
    clipboard('granted');
    await onCanvas();

    expect(disabled()).toContain('Paste');
  });

  it('adds through the command of the kind', async () => {
    await onCanvas();
    await choose('Add class');

    await until(() => expect(model().classes).toHaveLength(4));
  });

  it.each([
    ['in view mode', () => TestBed.inject(ViewMode).toggle()],
    ['for a locked document', () => diagram.store.lock()],
  ])('offers no change %s', async (_, lock) => {
    clipboard('granted', 'text');
    lock();
    await onClass('clock');
    expect(labels()).toEqual(['Copy', 'Zoom to selection', 'Copy picture']);

    await onCanvas();
    await until(() => expect(labels()).toEqual(['Select all', 'Fit', 'Copy picture']));
  });

  it('is used by keyboard, closes with Escape and returns the focus', async () => {
    const flow = element.querySelector<HTMLElement>('cx-class-canvas f-flow')!;
    flow.focus();
    await onCanvas();
    await until(() => expect(document.activeElement?.textContent?.trim()).toBe('Add class'));
    const key = (name: string, code: number) =>
      document.activeElement!.dispatchEvent(
        new KeyboardEvent('keydown', { key: name, keyCode: code, bubbles: true, cancelable: true }),
      );

    key('ArrowDown', 40);
    expect(document.activeElement?.textContent?.trim()).toBe('Add package');
    key('Escape', 27);

    await until(() => expect(entries()).toEqual([]));
    expect(document.activeElement).toBe(flow);
  });
});
