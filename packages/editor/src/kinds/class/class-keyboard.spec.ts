import { ApplicationRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { classDiagramKind, parseClassDiagram, type ClassDiagram } from '@gravionlabs/cartouche-uml';
import { Canvas } from '../../canvas/canvas';
import { DocumentRegistry, type OpenDocument } from '../../documents/document-registry';
import { provideEditorKinds } from '../../documents/editor-kind';
import { Selection } from '../../documents/view-state';
import { HOST } from '../../host/host-token';
import { MemoryHost } from '../../host/memory-host';
import { Shell } from '../../shell/shell';
import { classDiagramEditor } from './class-diagram-editor';
import { CLASS_SHORTCUTS } from './class-shortcuts';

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
classes:
  - id: order
    name: Order
    package: domain
    position: { x: 40, y: 80 }
  - id: line
    name: Line
    package: domain
    position: { x: 260, y: 80 }
  - id: clock
    name: Clock
    position: { x: 40, y: 500 }
relations:
  - id: has
    kind: composition
    from: order
    to: line
  - id: reads
    kind: dependency
    from: order
    to: clock
`;

describe('class diagram editor with the keyboard', () => {
  let fixture: ComponentFixture<Shell>;
  let element: HTMLElement;
  let registry: DocumentRegistry;
  let document_: OpenDocument;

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
    // The focus and the keys of the document only work in a page.
    document.body.appendChild(element);
    await settle();
    document_ = await registry.open(classDiagramEditor, {
      model: parseClassDiagram(SAMPLE),
      name: 'Orders',
    });
    await settle();
    const canvas = fixture.debugElement.query(By.directive(Canvas)).componentInstance as Canvas;
    await rendered(canvas);
    await settle();
    flow().focus();
  });

  afterEach(() => element.remove());

  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
    await TestBed.inject(ApplicationRef).whenStable();
  };
  /** On a busy machine f-flow takes longer than `settle`; before that it takes no input. */
  const rendered = (canvas: Canvas) =>
    vi.waitFor(() => expect(canvas['rendered']()).toBe(true), { timeout: 4000 });
  const flow = () => element.querySelector<HTMLElement>('f-flow')!;
  const press = async (key: string, init: KeyboardEventInit = {}, on: Element = flow()) => {
    on.dispatchEvent(
      new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }),
    );
    await settle();
  };
  const alt = (key: string) => press(key, { altKey: true, code: key });
  const model = () => document_.store.model() as ClassDiagram;
  const selection = () => document_.injector.get(Selection);
  const select = async (...ids: string[]) => {
    selection().set(ids);
    await settle();
  };
  /** What f-flow shows as selected; not the minimap, which redraws only as the view moves. */
  const marked = () =>
    [...flow().querySelectorAll<HTMLElement>('.f-selected')]
      .filter((e) => !e.closest('f-minimap'))
      .map((e) => e.dataset['fNodeId'] ?? e.dataset['fGroupId'] ?? e.id);
  const rect = (id: string) => classDiagramKind.layout(model()).elements.get(id)!;
  const field = () => element.querySelector<HTMLInputElement>('input.rename')!;
  const said = () => element.querySelector('cx-class-canvas [role=status]')!.textContent?.trim();
  /** What the canvas itself tells screen readers. */
  const canvasSaid = () =>
    [...document.body.querySelectorAll(':scope > [aria-live]')].map((e) => e.textContent).join('');
  /** The field of a new class opens some frames later, after the flow has sorted the class in. */
  const naming = () => vi.waitFor(() => expect(document.activeElement).toBe(field() ?? 'field'));
  const type = async (name: string, key = 'Enter') => {
    field().value = name;
    await press(key, {}, field());
  };

  it('adds a class beside the selected one with N, named in the same undo step', async () => {
    const before = model();
    await select('order');

    await press('n');
    await naming();

    const added = model().classes.at(-1)!;
    expect(added).toMatchObject({ name: 'Class', package: 'domain' });
    expect(rect(added.id).y).toBe(rect('order').y);
    // Past Line, which is in the way.
    expect(rect(added.id).x).toBeGreaterThanOrEqual(rect('line').x + rect('line').width);
    expect([rect('order'), rect('line')]).toEqual([
      classDiagramKind.layout(before).elements.get('order'),
      classDiagramKind.layout(before).elements.get('line'),
    ]);
    expect(said()).toBe('Class added beside Order. Type its name, then press Enter.');

    await type('Invoice');

    expect(model().classes.at(-1)!.name).toBe('Invoice');
    expect(said()).toBe('Named Invoice');
    expect(document.activeElement).toBe(flow());
    expect(selection().ids()).toEqual([added.id]);
    expect(
      element.querySelector('[aria-label="Class Invoice, in package Domain"]')!.classList,
    ).toContain('f-selected');
    document_.store.undo();
    expect(model()).toBe(before);
    expect(document_.store.canUndo()).toBe(false);
    document_.store.redo();
    expect(model().classes.at(-1)!.name).toBe('Invoice');
  });

  it('keeps the new class under its first name when renaming is left with Escape', async () => {
    await select('clock');
    await press('N', { shiftKey: false });
    await naming();

    await type('Timer', 'Escape');

    expect(model().classes.at(-1)!.name).toBe('Class');
    expect(model().classes.at(-1)!.package).toBeUndefined();
    expect(said()).toBe('Name kept: Class');
    // A later renaming is a step of its own.
    await press('F2');
    await type('Timer');
    document_.store.undo();
    expect(model().classes.at(-1)!.name).toBe('Class');
  });

  const addField = () => element.querySelector<HTMLTextAreaElement>('textarea.add')!;
  const barButtons = () => [...element.querySelectorAll<HTMLElement>('cx-member-bar button')];

  it.each([
    ['a', 'New attribute'],
    ['m', 'New method'],
  ])('opens a field with %s and ends it with Escape', async (key, name) => {
    const before = model();
    await select('order');
    await press(key);

    expect(addField().getAttribute('aria-label')).toBe(name);
    expect(document.activeElement).toBe(addField());

    await press('Escape', {}, addField());
    expect(addField()).toBeNull();
    expect(document.activeElement).toBe(flow());
    expect(model()).toBe(before);
  });

  it('adds nothing with A or M without one selected class, or in a field', async () => {
    for (const ids of [[], ['has'], ['order', 'line'], ['domain']]) {
      await select(...ids);
      await press('a');
      await press('m');
    }
    expect(addField()).toBeNull();

    await select('order');
    await press('F2');
    await press('a', {}, field());
    await press('m', {}, field());
    expect(addField()).toBeNull();
  });

  it('reaches the bar with Tab, and from its end the packages', async () => {
    await select('order');
    await press('Tab');
    expect(document.activeElement).toBe(barButtons()[0]);

    await press('Tab', { shiftKey: true }, barButtons()[0]);
    expect(document.activeElement).toBe(flow());

    barButtons()[2]!.focus();
    await press('Tab', {}, barButtons()[2]);
    expect(document.activeElement).toBe(element.querySelector('.f-group'));
  });

  it('works the menu of the bar with the keyboard, without moving the diagram', async () => {
    const before = model();
    await select('clock');
    const more = barButtons()[2]!;
    more.focus();
    more.click();
    await settle();
    const items = [...element.querySelectorAll<HTMLElement>('cx-member-bar [role=menuitem]')];
    expect(document.activeElement).toBe(items[0]);

    await press('ArrowDown', {}, items[0]);
    expect(document.activeElement).toBe(items[1]);
    await press('Escape', {}, items[1]);
    expect(document.activeElement).toBe(more);
    expect(element.querySelector('cx-member-bar [role=menu]')).toBeNull();
    expect(selection().ids()).toEqual(['clock']);
    expect(model()).toBe(before);
  });

  it('adds nothing with N without one selected class, or in a field', async () => {
    const before = model();
    for (const ids of [[], ['has'], ['order', 'line'], ['domain']]) {
      await select(...ids);
      await press('n');
    }
    await select('order');
    await press('F2');
    await press('n', {}, field());

    expect(model()).toBe(before);
  });

  const nameOf = (label: string) =>
    element.querySelector(`[aria-label="${label}"] .name, [aria-label="${label}"] .package-name`)!;
  const ORDER = 'Class Order, in package Domain';
  const doubleClick = async (on: Element, init: MouseEventInit = {}) => {
    const event = new MouseEvent('dblclick', { bubbles: true, cancelable: true, ...init });
    on.dispatchEvent(event);
    await settle();
  };
  /** A press on the canvas, let go `far` px away from where it began. */
  const pressOn = (on: Element, far = 0) => {
    on.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
    document.dispatchEvent(new MouseEvent('pointerup', { clientX: far }));
  };

  it.each([
    [ORDER, 'order', 'Order'],
    ['Package Domain', 'domain', 'Domain'],
  ])('renames %s with a double click on its name, as one undo step', async (label, id, name) => {
    const before = model();

    await doubleClick(nameOf(label));

    expect(selection().ids()).toEqual([id]);
    expect(field().value).toBe(name);
    expect(document.activeElement).toBe(field());
    expect([field().selectionStart, field().selectionEnd]).toEqual([0, name.length]);
    await type('Other');
    expect(nameOf(label.replace(name, 'Other')).textContent).toBe('Other');
    document_.store.undo();
    expect(model()).toBe(before);
    expect(document_.store.canUndo()).toBe(false);
  });

  it.each([
    ['Escape', 'Other'],
    ['Enter', '  '],
  ])('keeps the name after a double click with %s and "%s"', async (key, value) => {
    const before = model();

    await doubleClick(nameOf(ORDER));
    await type(value, key);

    expect(field()).toBeNull();
    expect(model()).toBe(before);
  });

  it('does not rename after a drag, with a modifier or in a locked document', async () => {
    pressOn(nameOf(ORDER), 40);
    await doubleClick(nameOf(ORDER));
    expect(field()).toBeNull();
    // Nor when the drag was the first of the two presses.
    pressOn(nameOf(ORDER), 40);
    pressOn(nameOf(ORDER));
    await doubleClick(nameOf(ORDER));
    expect(field()).toBeNull();
    // Nor after a drag that ends where it began.
    pressOn(nameOf(ORDER));
    nameOf(ORDER).dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
    document.dispatchEvent(new MouseEvent('pointermove', { clientX: 40 }));
    document.dispatchEvent(new MouseEvent('pointermove'));
    document.dispatchEvent(new MouseEvent('pointerup'));
    await doubleClick(nameOf(ORDER));
    expect(field()).toBeNull();

    pressOn(nameOf(ORDER));
    pressOn(nameOf(ORDER));
    await doubleClick(nameOf(ORDER), { ctrlKey: true });
    expect(field()).toBeNull();

    const unlock = document_.store.lock();
    await doubleClick(nameOf(ORDER));
    expect(field()).toBeNull();

    unlock();
    await doubleClick(nameOf(ORDER));
    expect(field().value).toBe('Order');
  });

  it('moves a class by one grid step with Alt and an arrow', async () => {
    await select('clock');
    const { x, y } = rect('clock');

    await alt('ArrowRight');
    await alt('ArrowDown');

    expect(rect('clock')).toMatchObject({ x: x + 20, y: y + 20 });
    expect(selection().ids()).toEqual(['clock']);
    expect(said()).toBe('Clock moved down');
    document_.store.undo();
    expect(rect('clock')).toMatchObject({ x: x + 20, y });
    await alt('ArrowLeft');
    await alt('ArrowUp');
    expect(rect('clock')).toMatchObject({ x, y: y - 20 });
  });

  it('selects the nearest element with the arrows and follows a relation with Ctrl', async () => {
    const before = model();
    await select('order');

    await press('ArrowDown');
    expect(selection().ids()).toEqual(['reads']);
    expect(canvasSaid()).toContain('Dependency from Order to Clock');

    await select('order');
    await press('ArrowRight', { ctrlKey: true });
    expect(selection().ids()).toEqual(['has']);
    await press('ArrowRight', { ctrlKey: true });
    expect(selection().ids()).toEqual(['line']);
    expect(canvasSaid()).toContain('Class Line');
    expect(model()).toBe(before);
  });

  /** jsdom lays out nothing, so f-flow could tell no direction from another. */
  const measure = () => {
    for (const card of element.querySelectorAll<HTMLElement>('.f-node')) {
      const name = card.querySelector('.name')!.textContent!.trim();
      const { x, y, width, height } = rect(model().classes.find((c) => c.name === name)!.id);
      vi.spyOn(card, 'getBoundingClientRect').mockReturnValue({
        x,
        y,
        width,
        height,
        left: x,
        top: y,
        right: x + width,
        bottom: y + height,
      } as DOMRect);
    }
  };

  it('lists the shortcuts of class diagrams with the shared ones', async () => {
    await press('?');

    const names = [...element.querySelectorAll('cx-shortcuts-dialog td')].map((e) => e.textContent);
    expect(names).toEqual(
      expect.arrayContaining([
        'Select the nearest element',
        ...CLASS_SHORTCUTS.map(({ name }) => name),
      ]),
    );
  });

  it('relates two classes with C, the arrows and Enter, and announces it', async () => {
    await select('order');
    measure();

    await press('c');
    // One target per class, whatever lines end there, the nearest one first.
    expect(canvasSaid()).toContain('Class Line, in package Domain, target');
    expect(canvasSaid()).toContain('of 3');
    await press('ArrowDown');
    expect(canvasSaid()).toContain('Class Clock, target');
    await press('ArrowUp');
    expect(canvasSaid()).toContain('Class Line');
    await press('Enter');
    expect(element.querySelector('cx-relation-choice h2')!.textContent).toBe(
      'Relation from Order to Line',
    );
    element.querySelector<HTMLButtonElement>('cx-relation-choice .kind')!.click();
    await settle();

    expect(model().relations.at(-1)).toMatchObject({ from: 'order', to: 'line' });
    expect(said()).toBe('Association from Order to Line added');
  });

  it('ignores N and Alt with an arrow while a relation waits for its target', async () => {
    const before = model();
    await select('order');
    measure();

    await press('c');
    await press('n');
    await alt('ArrowDown');
    await press('n', {}, document.body);

    expect(model()).toBe(before);
    expect(selection().ids()).toEqual(['order']);
    // Alt with an arrow did not steer the target either.
    await press('Enter');
    expect(element.querySelector('cx-relation-choice h2')!.textContent).toBe(
      'Relation from Order to Line',
    );
    await press('Escape', {}, element.querySelector('cx-relation-choice .kind')!);

    await press('c');
    await press('Escape');
    await alt('ArrowRight');
    expect(model()).not.toBe(before);
  });

  it('starts a relation with C pressed before f-flow has taken the selection', async () => {
    selection().set(['order']);
    // The canvas has asked f-flow for it, whose timer has not run yet.
    TestBed.tick();
    flow().dispatchEvent(
      new KeyboardEvent('keydown', { key: 'c', bubbles: true, cancelable: true }),
    );
    await settle();

    expect(canvasSaid()).toContain('Class Line, in package Domain, target');
  });

  it.each([
    ['Ctrl with an arrow', 'ArrowRight', { ctrlKey: true }, ['has']],
    ['Escape', 'Escape', {}, []],
  ])(
    'keeps what %s selects before f-flow has taken the selection',
    async (_, key, init, selected) => {
      selection().set(['order']);
      TestBed.tick();
      flow().dispatchEvent(
        new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }),
      );
      await settle();

      expect(selection().ids()).toEqual(selected);
      expect(marked()).toEqual(selected);
    },
  );

  it('ends a relation started with C without a change on Escape', async () => {
    const before = model();
    await select('order');

    await press('c');
    await press('Escape');
    expect(element.querySelector('cx-relation-choice')).toBeNull();
    expect(canvasSaid()).toContain('Connection cancelled');

    await press('c');
    await press('Enter');
    await press('Escape', {}, element.querySelector('cx-relation-choice .kind')!);

    expect(said()).toBe('No relation added');
    expect(model()).toBe(before);
  });
});
