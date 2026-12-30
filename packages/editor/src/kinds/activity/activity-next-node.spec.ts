// The node added where a flow was let go on the empty canvas.
import { ApplicationRef } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import {
  type ActivityDiagram,
  drawActivityFlows,
  layoutActivityDiagram,
  parseActivityDiagram,
} from '@gravionlabs/cartouche-uml';
import { Canvas } from '../../canvas/canvas';
import { INSERT_SIZE, insertPoint } from '../../canvas/canvas-lines';
import { GridPreference } from '../../canvas/grid-preference';
import { ViewMode } from '../../canvas/view-mode';
import { DocumentRegistry, type OpenDocument } from '../../documents/document-registry';
import { provideEditorKinds } from '../../documents/editor-kind';
import { Selection } from '../../documents/view-state';
import { HOST } from '../../host/host-token';
import { MemoryHost } from '../../host/memory-host';
import { Shell } from '../../shell/shell';
import { activityDiagramEditor } from './activity-diagram-editor';

// jsdom has no ResizeObserver; f-flow uses it to track node sizes.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

const SAMPLE = `kind: activity-diagram
version: 1
name: Order
lanes:
  - { id: sales, name: Sales }
  - { id: stock, name: Stock }
nodes:
  - { id: check, name: Check order, lane: sales }
  - { id: ship, name: Ship, lane: stock }
  - { id: done, type: final, lane: stock }
flows:
  - { id: go, from: check, to: ship }
  - { id: end, from: ship, to: done }
`;

describe('a flow let go on the empty canvas of an activity diagram', () => {
  let fixture: ComponentFixture<Shell>;
  let element: HTMLElement;
  let opened: OpenDocument;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: HOST, useValue: new MemoryHost() },
        provideEditorKinds(activityDiagramEditor),
      ],
    });
    fixture = TestBed.createComponent(Shell);
    element = fixture.nativeElement;
    // The focus only works in a page.
    document.body.append(element);
    await settle();
    opened = await TestBed.inject(DocumentRegistry).open(activityDiagramEditor, {
      model: parseActivityDiagram(SAMPLE),
      name: 'Order',
    });
    await settle();
    await drawn();
    await settle();
  });

  afterEach(() => {
    fixture.destroy();
    element.remove();
  });

  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
    await TestBed.inject(ApplicationRef).whenStable();
  };
  /** On a busy machine f-flow takes longer than `settle`; before that it takes no input. */
  const until = (check: () => void) => vi.waitFor(check, { timeout: 4000 });
  const drawn = () => until(() => expect(canvas().shown()).toBe(true));
  const canvas = () => fixture.debugElement.query(By.directive(Canvas)).componentInstance as Canvas;
  const model = () => opened.store.model() as ActivityDiagram;
  const said = () => element.querySelector('cx-activity-canvas .announcement')!.textContent;
  const entries = () => [...document.querySelectorAll<HTMLElement>('.hx-menu-item')];
  const field = () => element.querySelector<HTMLTextAreaElement>('textarea.rename');
  /** Below the nodes of the lane of the stock, still inside of it. */
  const below = () => {
    const { x, y, width, height } = layoutActivityDiagram(model()).lanes![1]!;
    return { x: x + width / 2, y: y + height - 1 };
  };
  const letGo = (sourceId: string) =>
    canvas().lineLetGo.emit({ sourceId, at: below(), point: { x: 100, y: 100 } });
  async function choose(label: string): Promise<void> {
    await until(() => expect(entries()).not.toEqual([]));
    entries()
      .find((entry) => entry.textContent!.trim() === label)!
      .click();
    await settle();
  }

  it('asks which node to add, and names it in the same step of undo', async () => {
    const before = model();

    letGo('check');
    await until(() => expect(entries()).not.toEqual([]));
    expect(entries().map((entry) => entry.textContent!.trim())).toEqual([
      'Action',
      'Decision',
      'Fork',
      'End',
    ]);
    expect(model()).toBe(before);
    await choose('Action');

    const added = model().nodes.at(-1)!;
    expect(added).toMatchObject({ type: 'action', name: 'Action', lane: 'stock' });
    expect(model().flows.at(-1)).toMatchObject({ from: 'check', to: added.id });
    expect(opened.injector.get(Selection).ids()).toEqual([added.id]);
    expect(said()).toBe('Action added after Check order. Type its name, then press Enter.');

    await until(() => expect(document.activeElement).toBe(field() ?? 'field'));
    field()!.value = 'Pack';
    field()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await settle();
    expect(model().nodes.at(-1)!.name).toBe('Pack');
    opened.store.undo();
    expect(model()).toBe(before);
    expect(opened.store.canUndo()).toBe(false);
  });

  it('puts a decision into renaming too', async () => {
    letGo('check');
    await choose('Decision');

    expect(model().nodes.at(-1)!.type).toBe('decision');
    await until(() => expect(document.activeElement).toBe(field() ?? 'field'));
  });

  it.each([
    ['Fork', 'fork'],
    ['End', 'final'],
  ])('adds %s, which has no name, and says so', async (label, type) => {
    letGo('check');
    await choose(label);
    await settle();

    expect(model().nodes.at(-1)!.type).toBe(type);
    expect(said()).toBe(`${label} added after Check order`);
    expect(field()).toBeNull();
  });

  it('puts the node on the grid while snapping is on', async () => {
    const grid = TestBed.inject(GridPreference);
    grid.setSnap(true);
    onTestFinished(() => grid.setSnap(false));
    letGo('check');
    await choose('End');

    const { x, y } = model().nodes.at(-1)!.position!;
    expect([Math.abs(x % 20), Math.abs(y % 20)]).toEqual([10, 10]);
  });

  it('opens no menu for a flow from an end, and says why', async () => {
    letGo('done');
    await settle();

    expect(entries()).toEqual([]);
    expect(said()).toBe('No flow from End: nothing leads out of an end');
  });

  it.each(['view mode', 'a locked document'])('offers nothing in %s', async (mode) => {
    if (mode === 'view mode') TestBed.inject(ViewMode).toggle();
    else opened.store.lock();

    letGo('check');
    letGo('done');
    await settle();

    expect(entries()).toEqual([]);
    expect(said()).toBe('');
  });

  it.each(['view mode', 'locked', 'without the node'])(
    'adds nothing when the document is %s by the time of the choice',
    async (state) => {
      letGo('check');
      await until(() => expect(entries()).not.toEqual([]));
      if (state === 'view mode') TestBed.inject(ViewMode).toggle();
      else if (state === 'locked') opened.store.lock();
      else {
        opened.store.apply((current) => {
          const diagram = current as ActivityDiagram;
          return { ...diagram, nodes: diagram.nodes.slice(1), flows: diagram.flows.slice(1) };
        });
      }
      const before = model();
      await choose('Action');

      expect(model()).toBe(before);
      expect(said()).toBe('');
    },
  );

  async function shiftN(selected: string): Promise<void> {
    opened.injector.get(Selection).set([selected]);
    await settle();
    const event = { key: 'N', shiftKey: true, bubbles: true, cancelable: true };
    element.querySelector('f-flow')!.dispatchEvent(new KeyboardEvent('keydown', event));
    await settle();
  }

  it('asks for the type with Shift+N, and adds it after the selected one in one step', async () => {
    const before = model();

    await shiftN('check');
    await choose('Decision');

    const added = model().nodes.at(-1)!;
    expect(added).toMatchObject({ type: 'decision', lane: 'sales' });
    expect(model().flows.at(-1)).toMatchObject({ from: 'check', to: added.id });
    expect(opened.injector.get(Selection).ids()).toEqual([added.id]);
    expect(said()).toBe('Decision added after Check order. Type its name, then press Enter.');
    opened.store.undo();
    expect(model()).toBe(before);
    expect(opened.store.canUndo()).toBe(false);
  });

  it('adds the chosen type without a line after Shift+N on an end, and says so', async () => {
    const before = model().flows;

    await shiftN('done');
    await choose('Decision');

    expect(model().nodes.at(-1)).toMatchObject({ type: 'decision', lane: 'stock' });
    expect(model().flows).toEqual(before);
    expect(said()).toBe(
      'Decision added beside End, without a line: nothing leads out of an end. ' +
        'Type its name, then press Enter.',
    );
  });

  it.each([
    ['Fork', 'fork'],
    ['End', 'final'],
  ])('adds %s after Shift+N, and says so without asking for a name', async (label, type) => {
    await shiftN('check');
    await choose(label);

    expect(model().nodes.at(-1)!.type).toBe(type);
    expect(said()).toBe(`${label} added after Check order`);
    expect(field()).toBeNull();
  });

  it('opens no menu with Shift+N while locked', async () => {
    opened.store.lock();

    await shiftN('check');

    expect(entries()).toEqual([]);
  });

  it('keeps the "+" of a flow off a guard with wide characters', async () => {
    const wide = parseActivityDiagram(`kind: activity-diagram
version: 1
name: Order
direction: left-right
nodes:
  - { id: a, name: A, position: { x: 0, y: 0 } }
  - { id: b, name: B, position: { x: 500, y: 0 } }
flows:
  - { id: go, from: a, to: b, guard: 承認された注文をすべて確認する場合 }
`);
    opened.store.apply(() => wide);
    await settle();
    const { box } = drawActivityFlows(wide, layoutActivityDiagram(wide)).guards[0]!;
    const { path, texts } = canvas().connections()[0]!;

    const { x, y } = insertPoint(path!, texts);

    const half = INSERT_SIZE / 2;
    // Beside the guard, or above or below it.
    expect(
      x + half <= box.x ||
        x - half >= box.x + box.width ||
        y + half <= box.y ||
        y - half >= box.y + box.height,
    ).toBe(true);
  });

  it('offers no end for inserting, and names the node put into the line', async () => {
    opened.injector.get(Selection).set(['go']);
    await settle();
    await until(() => expect(element.querySelector('button.cx-line-insert')).not.toBeNull());

    element.querySelector<HTMLButtonElement>('button.cx-line-insert')!.click();
    await until(() => expect(entries()).not.toEqual([]));
    expect(entries().map((entry) => entry.textContent!.trim())).toEqual([
      'Action',
      'Decision',
      'Fork',
    ]);
    await choose('Action');

    const added = model().nodes.at(-1)!;
    expect(opened.injector.get(Selection).ids()).toEqual([added.id]);
    await until(() => expect(document.activeElement).toBe(field() ?? 'field'));
  });
});
