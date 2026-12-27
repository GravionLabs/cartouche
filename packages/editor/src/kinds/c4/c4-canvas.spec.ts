import { ApplicationRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import {
  type C4Diagram,
  c4DiagramKind,
  layoutC4Diagram,
  parseC4Diagram,
} from '@gravionlabs/cartouche-c4';
import { Canvas } from '../../canvas/canvas';
import { DocumentRegistry, type OpenDocument } from '../../documents/document-registry';
import { provideEditorKinds } from '../../documents/editor-kind';
import { Selection } from '../../documents/view-state';
import { HOST } from '../../host/host-token';
import { MemoryHost } from '../../host/memory-host';
import { DocumentFiles } from '../../shell/document-files';
import { Shell } from '../../shell/shell';
import { c4DiagramEditor } from './c4-diagram-editor';

// jsdom has no ResizeObserver; f-flow uses it to track node sizes.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

const SAMPLE = `kind: c4-diagram
version: 1
name: Shop
elements:
  - id: customer
    type: person
    name: Customer
    description: Buys goods
    external: true
  - id: platform
    type: boundary
    name: Platform
  - id: inner
    type: boundary
    name: Backend
    parent: platform
  - id: web
    type: container
    name: Web
    technology: Angular
    color: blue
    parent: platform
  - id: db
    type: container
    name: Orders
    shape: database
    parent: inner
  - id: bus
    type: container
    name: Events
    shape: queue
    parent: inner
  - id: pay
    name: Payments
  - id: empty
    type: boundary
    name: Later
relations:
  - id: uses
    from: customer
    to: web
    text: orders
    technology: HTTPS
  - id: stores
    from: web
    to: db
  - id: charges
    from: web
    to: pay
`;

describe('C4 diagram editor', () => {
  let fixture: ComponentFixture<Shell>;
  let element: HTMLElement;
  let registry: DocumentRegistry;
  let host: MemoryHost;

  beforeEach(async () => {
    host = new MemoryHost();
    TestBed.configureTestingModule({
      providers: [{ provide: HOST, useValue: host }, provideEditorKinds(c4DiagramEditor)],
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
  async function open(model: C4Diagram = parseC4Diagram(SAMPLE)): Promise<OpenDocument> {
    const document = await registry.open(c4DiagramEditor, { model, name: 'Shop' });
    await drawn();
    return document;
  }
  const canvas = () => fixture.debugElement.query(By.directive(Canvas)).componentInstance as Canvas;
  const model = (document: OpenDocument) => document.store.model() as C4Diagram;
  const elementOf = (document: OpenDocument, id: string) =>
    model(document).elements.find((e) => e.id === id);
  const layout = (document: OpenDocument) => layoutC4Diagram(model(document)).elements;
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
  const press = async (target: Element, key: string, ctrlKey = false) => {
    const init = { key, ctrlKey, bubbles: true, cancelable: true };
    target.dispatchEvent(new KeyboardEvent('keydown', init));
    await settle();
  };
  const heading = () =>
    [...element.querySelectorAll('cx-c4-inspector .heading > *')].map((e) => e.textContent?.trim());
  const nameField = () => element.querySelector<HTMLInputElement>('cx-c4-inspector [name=name]')!;

  it('loads its components only when a document is made', async () => {
    const module = await c4DiagramEditor.load();
    const { id, label, filePatterns } = module.kind;

    expect(c4DiagramEditor).toMatchObject({ id, label, filePatterns });
    expect(module.kind).toBe(c4DiagramKind);
  });

  it('shows what the SVG shows: cards, shapes, boundaries, lines, places and legend', async () => {
    await open();
    const diagram = parseC4Diagram(SAMPLE);
    const { elements, routes, labels, legend } = layoutC4Diagram(diagram);
    const boxOf = (id: string) => {
      const { x, y } = elements.get(id)!;
      return { id, position: { x, y } };
    };

    expect(canvas().groups()).toMatchObject(['platform', 'inner'].map(boxOf));
    expect(canvas().nodes()).toMatchObject(
      ['customer', 'web', 'db', 'bus', 'pay', 'empty'].map(boxOf),
    );
    expect(
      canvas()
        .nodes()
        .map(({ parentId }) => parentId),
    ).toEqual([undefined, 'platform', 'inner', 'inner', undefined, undefined]);
    expect(
      canvas()
        .connections()
        .map(({ path }) => path),
    ).toEqual(['uses', 'stores', 'charges'].map((id) => routes.get(id)));
    expect(
      canvas()
        .connections()
        .flatMap(({ texts }) => texts!.map(({ text, position }) => [text, position])),
    ).toEqual(labels.map(({ text, x, y }) => [text, { x, y }]));

    const looks = (look: string) => element.querySelectorAll(`.look-${look}`).length;
    expect(['person', 'system', 'application', 'database', 'queue', 'boundary'].map(looks)).toEqual(
      [1, 1, 1, 1, 1, 3],
    );
    expect(element.querySelectorAll('.external .part-second')).toHaveLength(1);
    expect(element.querySelectorAll('.look-application .part-dot')).toHaveLength(3);
    expect(named('Person Customer').textContent).toContain('Buys goods');
    expect(named('Container Web').textContent).toContain('[Container: Angular]');

    const listed = [...element.querySelectorAll('cx-relation-legend li')];
    expect(element.querySelector('cx-relation-legend summary')!.textContent).toBe('Legend');
    expect(listed.map((li) => li.textContent?.trim())).toEqual(
      legend!.entries.map(({ text }) => text),
    );
  });

  it('changes nothing by opening', async () => {
    const document = await open();

    expect(document.store.canUndo()).toBe(false);
    expect(model(document)).toEqual(parseC4Diagram(SAMPLE));
  });

  it('saves a new diagram with the ending of the kind', async () => {
    const document = await open(c4DiagramKind.create('New'));

    await TestBed.inject(DocumentFiles).saveAs(document);

    expect(host.readFile('Shop.c4.yaml')).toContain('kind: c4-diagram');
  });

  it('adds each type of element, selects, renames and deletes it', async () => {
    const document = await open(c4DiagramKind.create('New'));
    await click('cx-c4-canvas .empty-diagram button');
    const added = [['system', 'System']];
    for (const [type, name] of [
      ['person', 'Person'],
      ['container', 'Container'],
      ['boundary', 'Boundary'],
    ]) {
      await click(`[data-action="add-${type}"]`);
      added.push([type!, name!]);
      expect(document.injector.get(Selection).ids()).toEqual([type]);
      expect(heading()).toEqual([name, name]);
    }
    expect(model(document).elements.map(({ type, name }) => [type, name])).toEqual(added);

    for (const [id, label] of [
      ['person', 'Person Person'],
      ['system', 'System System'],
      ['container', 'Container Container'],
      ['boundary', 'Boundary Boundary'],
    ] as const) {
      await select(document, id);
      await press(named(label), 'F2');
      const field = await vi.waitFor(() => {
        const found = element.querySelector<HTMLTextAreaElement>('cx-c4-canvas .rename')!;
        expect(found).not.toBeNull();
        return found;
      });
      field.value = `${id} renamed`;
      await press(field, 'Enter');
      expect(elementOf(document, id)?.name).toBe(`${id} renamed`);

      await select(document, id);
      await click('[data-action="delete"]');
      expect(elementOf(document, id)).toBeUndefined();
    }
    expect(model(document).elements).toEqual([]);
  });

  it('moves what a boundary holds with it, as one undo step', async () => {
    const document = await open();
    const before = layout(document);
    const { x, y } = before.get('platform')!;
    canvas().moved.emit([{ id: 'platform', position: { x: x + 300, y: y + 20 } }]);
    await settle();

    for (const id of ['platform', 'inner', 'web', 'db', 'bus']) {
      expect(layout(document).get(id)).toMatchObject({
        x: before.get(id)!.x + 300,
        y: before.get(id)!.y + 20,
      });
    }
    expect(layout(document).get('pay')).toMatchObject({
      x: before.get('pay')!.x,
      y: before.get('pay')!.y,
    });
    document.store.undo();
    expect(model(document)).toEqual(parseC4Diagram(SAMPLE));
  });

  const marked = () =>
    [...element.querySelectorAll('.drop-target .name')].map((e) => e.textContent);
  const centerOf = (document: OpenDocument, id: string) => {
    const { x, y, width, height } = layout(document).get(id)!;
    return { x: x + width / 2, y: y + height / 2 };
  };
  /** Lets go of the elements with the pointer at `at`, each moved there. */
  const drop = async (ids: readonly string[], at: { x: number; y: number }) => {
    canvas().moved.emit(ids.map((id) => ({ id, position: at, at })));
    await settle();
  };
  const parentsOf = (document: OpenDocument, ...ids: string[]) =>
    ids.map((id) => elementOf(document, id)?.parent);
  /** Far from everything. */
  const OUTSIDE = { x: 4000, y: 4000 };

  it('marks the boundary that would take what is dragged, and none for itself', async () => {
    const document = await open();
    const over = async (ids: string[], at: { x: number; y: number }) => {
      canvas().draggedOver.emit({ ids, at });
      await settle();
      return marked();
    };

    expect(await over(['pay'], centerOf(document, 'empty'))).toEqual(['Later']);
    expect(await over(['pay'], centerOf(document, 'db'))).toEqual(['Backend']);
    // Neither into itself nor into what it holds, and no other element takes one.
    expect(await over(['platform'], centerOf(document, 'db'))).toEqual([]);
    expect(await over(['empty'], centerOf(document, 'empty'))).toEqual([]);
    expect(await over(['customer'], centerOf(document, 'pay'))).toEqual([]);
    canvas().draggedOver.emit(undefined);
    await settle();
    expect(marked()).toEqual([]);

    const unlock = document.store.lock();
    expect(await over(['pay'], centerOf(document, 'empty'))).toEqual([]);
    unlock();
    expect(document.store.canUndo()).toBe(false);
  });

  it.each(['customer', 'pay', 'web', 'empty'])(
    'drops %s into an empty boundary and out again, moving nothing beside it',
    async (id) => {
      const document = await open(
        parseC4Diagram(
          SAMPLE.replace(
            'name: Later\n',
            'name: Later\n  - id: box\n    type: boundary\n    name: Box\n',
          ),
        ),
      );
      const before = model(document);
      const places = layout(document);
      const beside = ['customer', 'web', 'db', 'bus', 'pay', 'empty'].filter((e) => e !== id);

      await drop([id], centerOf(document, 'box'));
      expect(parentsOf(document, id)).toEqual(['box']);
      for (const other of beside) {
        expect(layout(document).get(other)).toEqual(places.get(other));
      }
      expect(model(document).relations).toEqual(before.relations);
      expect(spoken()).toContain('moved into Box');
      document.store.undo();
      expect(model(document)).toBe(before);
      document.store.redo();

      const frame = layout(document).get('box')!;
      await drop([id], OUTSIDE);
      expect(parentsOf(document, id)).toEqual([undefined]);
      expect(spoken()).toContain('moved out of Box');
      // The emptied boundary stays where its frame was, and is as small as before.
      const { width, height } = places.get('box')!;
      expect(layout(document).get('box')).toEqual({ x: frame.x, y: frame.y, width, height });
      expect(model(document).relations).toEqual(before.relations);
    },
  );

  it('grows and shrinks a boundary with what is dropped, a boundary with its content', async () => {
    const document = await open();
    const before = model(document);
    const sizeOf = (id: string) => {
      const { width, height } = layout(document).get(id)!;
      return width * height;
    };
    const small = sizeOf('empty');

    await drop(['inner'], centerOf(document, 'empty'));
    expect(parentsOf(document, 'inner', 'db', 'bus')).toEqual(['empty', 'inner', 'inner']);
    expect(sizeOf('empty')).toBeGreaterThan(small);
    document.store.undo();
    expect(model(document)).toBe(before);

    const platform = sizeOf('platform');
    await drop(['inner'], OUTSIDE);
    expect(parentsOf(document, 'inner', 'db')).toEqual([undefined, 'inner']);
    expect(sizeOf('platform')).toBeLessThan(platform);
  });

  it('drops several selected elements together, as one step', async () => {
    const document = await open();
    const before = model(document);

    await drop(['customer', 'pay', 'db'], centerOf(document, 'empty'));
    expect(parentsOf(document, 'customer', 'pay', 'db')).toEqual(['empty', 'empty', 'empty']);
    expect(model(document).relations).toEqual(before.relations);
    expect(spoken()).toBe('Customer and Orders and Payments moved into Later');
    document.store.undo();
    expect(model(document)).toBe(before);
  });

  it('only moves without a pointer', async () => {
    const document = await open();
    const position = centerOf(document, 'empty');

    canvas().moved.emit([{ id: 'pay', position }]);
    await settle();

    expect(parentsOf(document, 'pay')).toEqual([undefined]);
  });

  it('puts elements into boundaries and out again from the inspector', async () => {
    const document = await open();
    const list = () => element.querySelector<HTMLSelectElement>('cx-c4-inspector [name=parent]')!;
    const options = () => [...list().options].map((o) => o.textContent!.trim());
    const said = () => element.querySelector('cx-c4-inspector .announcement')!.textContent;

    await select(document, 'platform');
    expect(options()).toEqual(['None', 'Later']);

    await select(document, 'pay');
    expect(options()).toEqual(['None', 'Platform', 'Backend', 'Later']);
    list().value = 'empty';
    list().dispatchEvent(new Event('change'));
    await settle();
    expect(parentsOf(document, 'pay')).toEqual(['empty']);
    expect(said()).toBe('Payments moved into Later');

    await select(document, 'pay', 'web');
    expect(options()).toEqual([
      'Different boundaries',
      'No boundary',
      'Platform',
      'Backend',
      'Later',
    ]);
    list().value = '';
    await click('[data-action=move-into]');
    expect(parentsOf(document, 'pay', 'web')).toEqual([undefined, undefined]);
    expect(said()).toBe('Web and Payments moved out of Platform and Later');
    expect(model(document).relations).toHaveLength(3);
  });

  it('deletes a boundary and keeps what lies in it, and a selected relation', async () => {
    const document = await open();

    await select(document, 'inner');
    await click('cx-c4-inspector .footer button');
    expect(elementOf(document, 'db')?.parent).toBe('platform');

    await select(document, 'stores');
    expect(heading()).toEqual(['Relation', 'Web → Orders']);
    canvas().deleteRequested.emit(['stores']);
    await settle();
    expect(model(document).relations.map(({ id }) => id)).toEqual(['uses', 'charges']);
  });

  const spoken = () => element.querySelector('cx-c4-canvas .announcement')!.textContent;
  const connect = async (sourceId: string, targetId: string) => {
    canvas().connectRequested.emit({ sourceId, targetId });
    await settle();
  };
  const textField = () =>
    element.querySelector<HTMLTextAreaElement>('cx-c4-canvas .relation-text textarea');
  const openField = async () => {
    await until(() => expect(textField()).not.toBeNull());
    return textField()!;
  };

  it('adds a relation and takes its text in the same undo step', async () => {
    const document = await open();
    const before = model(document);

    await connect('customer', 'pay');
    const added = model(document).relations.at(-1)!;
    expect(added).toEqual({ id: added.id, from: 'customer', to: 'pay' });
    expect(document.injector.get(Selection).ids()).toEqual([added.id]);
    expect(spoken()).toContain('Relation from Customer to Payments added');

    const field = await openField();
    expect(field.getAttribute('aria-label')).toBe('Text');
    expect(globalThis.document.activeElement).toBe(field);
    field.value = ' pays with ';
    await press(field, 'Enter');

    expect(model(document).relations.at(-1)!.text).toBe('pays with');
    expect(textField()).toBeNull();
    expect(spoken()).toContain('Relation text: pays with');
    expect(globalThis.document.activeElement).toBe(element.querySelector('cx-c4-canvas f-flow'));
    document.store.undo();
    expect(model(document)).toBe(before);
    expect(document.store.canUndo()).toBe(false);
  });

  it('keeps a new relation without a text when the field is left with Escape', async () => {
    const document = await open();

    await connect('web', 'pay');
    const field = await openField();
    field.value = 'not this';
    await press(field, 'Escape');

    expect(textField()).toBeNull();
    expect(model(document).relations).toHaveLength(4);
    expect(model(document).relations.at(-1)!.text).toBeUndefined();
    expect(spoken()).toContain('Text of the relation kept');
  });

  it('keeps the text of one relation when the next is drawn', async () => {
    const document = await open();

    await connect('customer', 'pay');
    (await openField()).value = 'first';
    await connect('pay', 'db');
    await until(() => expect(textField()!.value).toBe(''));

    expect(model(document).relations.at(-2)!.text).toBe('first');
    expect(model(document).relations.at(-1)!.text).toBeUndefined();
  });

  it('draws no line from or to a boundary, and none to itself', async () => {
    const document = await open();
    const groups = ['Boundary Platform', 'Boundary Backend'].map(named);
    const empty = named('Boundary Later');

    for (const boundary of [...groups, empty]) {
      expect(boundary.querySelector(':scope > .cx-dot')).toBeNull();
      expect(boundary.querySelector(':scope > .cx-group-end')).toBeNull();
    }
    expect(empty.classList).toContain('f-connector-disabled');
    expect(named('System Payments').querySelector(':scope > .cx-dot')).not.toBeNull();

    for (const [from, to] of [
      ['web', 'platform'],
      ['empty', 'web'],
      ['web', 'web'],
    ] as const) {
      await connect(from, to);
    }
    expect(document.store.canUndo()).toBe(false);
    expect(textField()).toBeNull();
    expect(spoken()).toContain('No relation from Web to Web');
  });

  it('moves either end of a relation in one step, never to a boundary', async () => {
    const document = await open();
    const before = model(document);
    const relink = async (sourceId: string, targetId: string) => {
      canvas().relinked.emit({ id: 'uses', sourceId, targetId });
      await settle();
    };
    expect(
      canvas()
        .connections()
        .some(({ fixedEnds }) => fixedEnds),
    ).toBe(false);

    for (const [from, to] of [
      ['pay', 'web'],
      ['customer', 'db'],
    ] as const) {
      await relink(from, to);
      expect(model(document).relations[0]).toMatchObject({ id: 'uses', from, to, text: 'orders' });
      document.store.undo();
      expect(model(document)).toBe(before);
    }

    await relink('customer', 'platform');
    await relink('web', 'web');
    expect(model(document)).toBe(before);
    expect(spoken()).toContain('No relation from Web to Web');
  });

  it('draws and moves nothing while the document is locked', async () => {
    const document = await open();
    const unlock = document.store.lock();

    await connect('customer', 'pay');
    canvas().relinked.emit({ id: 'uses', sourceId: 'pay', targetId: 'web' });
    await settle();
    unlock();

    expect(model(document)).toEqual(parseC4Diagram(SAMPLE));
    expect(textField()).toBeNull();
  });

  it('shows the name in the inspector and renames there', async () => {
    const document = await open();
    expect(heading()).toEqual(['Diagram', 'Shop']);

    await select(document, 'pay');
    expect(heading()).toEqual(['System', 'Payments']);
    nameField().value = 'Bank';
    nameField().dispatchEvent(new Event('change'));
    await settle();
    expect(elementOf(document, 'pay')?.name).toBe('Bank');

    nameField().value = '';
    nameField().dispatchEvent(new Event('change'));
    await settle();
    expect(elementOf(document, 'pay')?.name).toBe('Bank');
    expect(nameField().value).toBe('Bank');

    await select(document, 'pay', 'web');
    expect(heading()).toEqual(['Selection', '2 elements']);
    await click('cx-c4-inspector .footer button');
    expect(model(document).elements.map(({ id }) => id)).not.toContain('pay');
    expect(model(document).elements.map(({ id }) => id)).not.toContain('web');
  });

  it('duplicates the selection and removes a cut one', async () => {
    const document = await open();

    await select(document, 'pay');
    await press(globalThis.document.body, 'd', true);
    expect(model(document).elements.filter(({ name }) => name === 'Payments')).toHaveLength(2);

    await select(document, 'pay');
    let text = '';
    const cut = new Event('cut', { bubbles: true, cancelable: true });
    Object.defineProperty(cut, 'clipboardData', {
      value: { setData: (_: string, value: string) => (text = value) },
    });
    globalThis.document.body.dispatchEvent(cut);
    await settle();
    expect(text).toContain('kind: c4-diagram');
    expect(elementOf(document, 'pay')).toBeUndefined();
  });

  it('lays out anew, changes direction and spacing, and aligns', async () => {
    const document = await open();
    await select(document, 'customer', 'pay');
    await click('[data-action=layout]');
    await click('[data-align=left]');

    expect(layout(document).get('pay')!.x).toBe(layout(document).get('customer')!.x);

    await click('[data-action=layout]');
    await click('[data-layout=anew]');
    expect(model(document).elements.some((e) => e.position)).toBe(false);

    await click('[data-action=layout]');
    await click('[data-direction=left-right]');
    expect(model(document).direction).toBe('left-right');

    await click('[data-action=layout]');
    await click('[data-spacing=compact]');
    expect(model(document).spacing).toBe('compact');
  });
});
