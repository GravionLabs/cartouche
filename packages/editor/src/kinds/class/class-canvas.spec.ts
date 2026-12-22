import { ApplicationRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { FCanvasComponent, FZoomDirective } from '@foblex/flow';
import { classDiagramKind, parseClassDiagram, type ClassDiagram } from '@gravionlabs/cartouche-uml';
import { Canvas } from '../../canvas/canvas';
import { CanvasControls } from '../../canvas/canvas-controls';
import { DocumentRegistry, type OpenDocument } from '../../documents/document-registry';
import { provideEditorKinds } from '../../documents/editor-kind';
import { Selection } from '../../documents/view-state';
import { HOST } from '../../host/host-token';
import { MemoryHost } from '../../host/memory-host';
import { Shell } from '../../shell/shell';
import { classDiagramEditor } from './class-diagram-editor';
import { LEGEND_STORAGE_KEY } from './relation-legend';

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

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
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
      localStorage.removeItem(LEGEND_STORAGE_KEY);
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
      expect(localStorage.getItem(LEGEND_STORAGE_KEY)).toBeNull();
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
      expect(localStorage.getItem(LEGEND_STORAGE_KEY)).toBe('folded');

      await fold();

      expect(details().open).toBe(true);
      expect(localStorage.getItem(LEGEND_STORAGE_KEY)).toBe('open');
    });

    it.each([
      ['folded', false],
      ['open', true],
    ])('starts as the user left it: %s', async (choice, unfolded) => {
      localStorage.setItem(LEGEND_STORAGE_KEY, choice);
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

  /** A drag with the mouse, through the events f-flow listens to. */
  const drag = async (target: Element, by: { x: number; y: number }) => {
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
    fire(target, 'pointerdown', 10, 10);
    fire(target, 'mousedown', 10, 10);
    await new Promise((resolve) => setTimeout(resolve, 20));
    // The first move past the threshold starts the drag, the next one drags.
    fire(document, 'mousemove', 20, 20);
    fire(document, 'mousemove', 10 + by.x, 10 + by.y);
    fire(document, 'pointerup', 10 + by.x, 10 + by.y);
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
});
