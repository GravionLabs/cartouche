import { ChangeDetectionStrategy, Component, signal, type Type, viewChild } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import {
  FCanvasComponent,
  FConnectionComponent,
  FDraggableDirective,
  FFlowComponent,
  FMoveNodesEvent,
  FNodeDirective,
  FSelectionChangeEvent,
  FZoomDirective,
} from '@foblex/flow';
import { DocumentStore } from '../documents/document-store';
import { DocumentView, Selection } from '../documents/view-state';
import { Canvas } from './canvas';
import styles from './canvas.css' with { loader: 'text' };
import { CanvasControls } from './canvas-controls';
import {
  type CanvasMenu,
  type CanvasMenuActions,
  type CanvasMenuRequest,
  CONTEXT_MENU,
} from './canvas-menu';
import {
  CanvasConnection,
  CanvasDrag,
  CanvasGroup,
  CanvasLineText,
  CanvasLineTextClick,
  CanvasMove,
  CanvasNode,
} from './canvas-model';
import { CanvasLineFieldTemplate, CanvasNodeTemplate } from './canvas-node-template';
import { type GridSize, GridPreference } from './grid-preference';
import { ViewMode } from './view-mode';
import { provideMemoryStorage } from '../testing/memory-storage';

// jsdom has no ResizeObserver; f-flow uses it to track node sizes.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

interface Box extends CanvasNode {
  readonly title: string;
}

const model = signal({});
const setNotice = vi.fn<(notice: string) => void>();

/** `near` is beside the panel of the tests below, `far` and the group `g` are under it. */
const LAYOUT = {
  elements: new Map([
    ['near', { x: 100, y: 100, width: 160, height: 80 }],
    ['far', { x: 800, y: 100, width: 160, height: 80 }],
    ['g', { x: 800, y: 100, width: 160, height: 80 }],
  ]),
};

@Component({
  imports: [Canvas, CanvasLineFieldTemplate, CanvasNodeTemplate],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [
    CanvasControls,
    Selection,
    { provide: DocumentStore, useValue: { model, kind: { layout: () => LAYOUT }, setNotice } },
  ],
  template: `
    <cx-canvas
      [nodes]="nodes()"
      [groups]="groups()"
      [connections]="connections()"
      [menu]="menu()"
      [editedText]="editedText()"
      [unsnapped]="unsnapped()"
      (textDoubleClicked)="clickedTexts.push($event)"
    >
      <ng-template cxLineField><input class="line-field" /></ng-template>
      <ng-template cxNode [cxNodeOf]="nodes()" let-node>
        <span class="title">{{ node.title }}</span>
      </ng-template>
    </cx-canvas>
  `,
})
class TestHost {
  readonly nodes = signal<readonly Box[]>([]);
  readonly groups = signal<readonly CanvasGroup[]>([]);
  readonly connections = signal<readonly CanvasConnection[]>([]);
  readonly menu = signal<CanvasMenuActions | undefined>(undefined);
  readonly editedText = signal<CanvasLineText | undefined>(undefined);
  readonly unsnapped = signal(false);
  readonly clickedTexts: CanvasLineTextClick[] = [];
  readonly canvas = viewChild.required(Canvas);
}

describe('Canvas', () => {
  let fixture: ComponentFixture<TestHost>;
  let element: HTMLElement;

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [provideMemoryStorage()] });
    fixture = TestBed.createComponent(TestHost);
    element = fixture.nativeElement;
    await fixture.whenStable();
  });

  const all = (selector: string) => element.querySelectorAll(selector);
  const inside = <T>(token: new (...args: never[]) => T): T =>
    fixture.debugElement.query(By.directive(token)).injector.get(token);
  async function showTwoBoxes(): Promise<void> {
    fixture.componentInstance.nodes.set([
      { id: 'a', title: 'Order', position: { x: 0, y: 0 } },
      { id: 'b', title: 'Item', position: { x: 300, y: 0 } },
    ]);
    fixture.componentInstance.connections.set([{ id: 'a-b', sourceId: 'a', targetId: 'b' }]);
    await fixture.whenStable();
  }

  it('is an empty grid that can be dragged and zoomed', () => {
    expect(all('f-flow')).toHaveLength(1);
    expect(all('button')).toHaveLength(0);
    expect(all('f-background pattern')).toHaveLength(1);
    expect(all('[fNode], .f-node')).toHaveLength(0);
    expect(all('f-connection')).toHaveLength(0);
    expect(inside(FZoomDirective).isEnabled()).toBe(true);
  });

  it('draws the nodes through the template, and the connections', async () => {
    await showTwoBoxes();

    expect([...all('.f-node .title')].map((e) => e.textContent)).toEqual(['Order', 'Item']);
    expect(all('f-connection')).toHaveLength(1);
  });

  it('gives f-flow a new selection before a key that comes before it is drawn', async () => {
    await showTwoBoxes();
    const selection = fixture.debugElement.query(By.directive(Canvas)).injector.get(Selection);
    inside(FFlowComponent).fFullRendered.emit('flow');
    selection.set(['a']);
    await fixture.whenStable();
    const select = vi.spyOn(inside(FFlowComponent), 'select');

    selection.set(['b']);
    element
      .querySelector('f-flow')!
      .dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Delete' }));

    expect(select).toHaveBeenCalledExactlyOnceWith(['b'], [], false);
  });

  /** A selects, is drawn, then B is selected; the keys come before the canvas has had a turn. */
  async function keysRightAfterSelecting(before: string[], next: string, ...keys: string[]) {
    await showTwoBoxes();
    const selection = fixture.debugElement.query(By.directive(Canvas)).injector.get(Selection);
    inside(FFlowComponent).fFullRendered.emit('flow');
    selection.set(before);
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 20));

    selection.set([next]);
    const flow = element.querySelector('f-flow')!;
    for (const key of keys) {
      flow.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    }
    return selection;
  }

  it.each(['Delete', 'Backspace'])('removes what was just selected with %s', async (key) => {
    const removed = vi.fn<(ids: readonly string[]) => void>();
    fixture.componentInstance.canvas().deleteRequested.subscribe(removed);

    await keysRightAfterSelecting(['a'], 'b', key);

    expect(removed).toHaveBeenCalledExactlyOnceWith(['b']);
  });

  it('moves what was just selected with Space and an arrow', async () => {
    const moved = vi.fn<(moves: readonly { id: string }[]) => void>();
    fixture.componentInstance.canvas().moved.subscribe(moved);

    await keysRightAfterSelecting(['a'], 'b', ' ', 'ArrowDown');
    // The release of Space puts down what it has moved.
    element
      .querySelector('f-flow')!
      .dispatchEvent(new KeyboardEvent('keyup', { key: ' ', bubbles: true }));
    await fixture.whenStable();

    expect(moved.mock.calls.map(([moves]) => moves.map(({ id }) => id))).toEqual([['b']]);
  });

  it('steps with an arrow from what was just selected', async () => {
    const selection = await keysRightAfterSelecting(['a'], 'b', 'ArrowLeft');
    await fixture.whenStable();

    // Left of `b` is the line to `a`; from `a` there is nothing to the left.
    expect(selection.ids()).toEqual(['a-b']);
  });

  it('gives up with Escape what was just selected', async () => {
    const selection = await keysRightAfterSelecting([], 'b', 'Escape');
    await fixture.whenStable();

    expect(selection.ids()).toEqual([]);
  });

  async function showTwoTexts(): Promise<void> {
    await showTwoBoxes();
    const at = { x: 200, y: 0 };
    fixture.componentInstance.connections.set([
      {
        id: 'a-b',
        sourceId: 'a',
        targetId: 'b',
        texts: [
          { key: 'label', text: 'has', position: at },
          { key: 'to', text: '0..*', position: at },
        ],
      },
      { id: 'b-a', sourceId: 'b', targetId: 'a' },
    ]);
    await fixture.whenStable();
  }
  const lineTexts = () => [...all('.cx-line-text')].map((e) => e.textContent);
  const fieldsOf = (line: string) =>
    element.querySelectorAll(`f-connection[id="${line}"] .cx-line-field .line-field`);

  it('says which text of which line was double-clicked', async () => {
    await showTwoTexts();
    const event = new MouseEvent('dblclick', { bubbles: true });

    all('.cx-line-text')[1]!.dispatchEvent(event);

    expect(fixture.componentInstance.clickedTexts).toEqual([{ lineId: 'a-b', key: 'to', event }]);
  });

  it('puts the field in the place of the edited text only', async () => {
    await showTwoTexts();

    fixture.componentInstance.editedText.set({ lineId: 'a-b', key: 'label' });
    await fixture.whenStable();

    expect(all('.line-field')).toHaveLength(1);
    expect(fieldsOf('a-b')).toHaveLength(1);
    expect(lineTexts()).toEqual(['0..*']);

    fixture.componentInstance.editedText.set(undefined);
    await fixture.whenStable();
    expect(all('.line-field')).toHaveLength(0);
    expect(lineTexts()).toEqual(['has', '0..*']);
  });

  it('shows the field also on a line that has no such text', async () => {
    await showTwoTexts();

    fixture.componentInstance.editedText.set({ lineId: 'b-a', key: 'label' });
    await fixture.whenStable();

    expect(fieldsOf('b-a')).toHaveLength(1);
    expect(lineTexts()).toEqual(['has', '0..*']);
  });

  it('takes a press anywhere on the handle of a selected line for one on its center', async () => {
    await showTwoBoxes();
    const line: FConnectionComponent = fixture.debugElement.query(
      By.css('f-connection'),
    ).componentInstance;
    const handle = line.fDragHandleEnd();
    const center = handle.point;
    const press = () =>
      handle.hostElement.dispatchEvent(
        new PointerEvent('pointerdown', { bubbles: true, clientX: 500, clientY: 400 }),
      );

    press();
    expect(handle.point).toBe(center);

    line.markAsSelected();
    press();
    expect(handle.point).toEqual({ x: 500, y: 400 });
    document.dispatchEvent(new PointerEvent('pointerup'));
    expect(handle.point).toBe(center);
  });

  it('leaves the browser no area to scroll when a field in it is focused or typed into', () => {
    // jsdom does not scroll, so the rule itself is checked.
    const rule = /cx-canvas,\s*cx-canvas \.f-flow \{\s*overflow: clip;/;
    expect(styles).toMatch(rule);
    expect(styles).not.toMatch(/overflow: (hidden|auto|scroll)/);
  });

  it('puts back what was dragged in a read-only document, and says of no move', async () => {
    await showTwoBoxes();
    const canvas = fixture.componentInstance.canvas();
    const moved = vi.fn<() => void>();
    canvas.moved.subscribe(moved);
    const move = () =>
      inside(FDraggableDirective).fMoveNodes.emit(
        new FMoveNodesEvent([{ id: 'a', position: { x: 40, y: 40 } }]),
      );

    move();
    expect(moved).toHaveBeenCalledOnce();

    TestBed.inject(ViewMode).setReadOnly();
    move();
    expect(moved).toHaveBeenCalledOnce();
  });

  /** Presses `a` and drags it, without a release. Returns what the canvas says of drags and moves. */
  async function startDrag() {
    await showTwoBoxes();
    const canvas = fixture.componentInstance.canvas();
    const dragged = vi.fn<(drag: CanvasDrag | undefined) => void>();
    const moved = vi.fn<(moves: readonly CanvasMove[]) => void>();
    canvas.draggedOver.subscribe(dragged);
    canvas.moved.subscribe(moved);
    const pointer = (type: string, clientX: number) =>
      new PointerEvent(type, { bubbles: true, clientX, clientY: 0 });
    element.querySelector('.f-node[data-cx-id=a]')!.dispatchEvent(pointer('pointerdown', 0));
    document.dispatchEvent(pointer('pointermove', 50));
    return { canvas, dragged, moved };
  }
  const escape = () => {
    const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    document.body.dispatchEvent(event);
    return event;
  };

  it('ends a drag at Escape without a move, and leaves the next Escape to others', async () => {
    const { canvas, dragged, moved } = await startDrag();
    expect(dragged).toHaveBeenLastCalledWith({ ids: ['a'], at: { x: 50, y: 0 } });
    expect(canvas.dragging()).toBe(true);
    const released = vi.fn<(at: number) => void>();
    const onRelease = (event: MouseEvent) => released(event.clientX);
    document.addEventListener('pointerup', onRelease);
    onTestFinished(() => document.removeEventListener('pointerup', onRelease));

    expect(escape().defaultPrevented).toBe(true);
    inside(FDraggableDirective).fMoveNodes.emit(
      new FMoveNodesEvent([{ id: 'a', position: { x: 50, y: 0 } }]),
    );

    // f-flow ends its drag only with a release, where the pointer is.
    expect(released).toHaveBeenCalledExactlyOnceWith(50);
    expect(dragged).toHaveBeenLastCalledWith(undefined);
    expect(canvas.dragging()).toBe(false);
    expect(moved).not.toHaveBeenCalled();
    expect(escape().defaultPrevented).toBe(false);
  });

  it('hears nothing more once it is destroyed, also in the middle of a drag', async () => {
    const { dragged } = await startDrag();
    dragged.mockClear();

    fixture.destroy();

    expect(escape().defaultPrevented).toBe(false);
    expect(dragged).not.toHaveBeenCalled();
  });

  describe('snapping to the grid', () => {
    /** `a` is off the grid, `b` is 33 right and 17 below it. */
    async function setUp(size: GridSize = 'normal', snap = true) {
      const grid = TestBed.inject(GridPreference);
      grid.setSize(size);
      grid.setSnap(snap);
      fixture.componentInstance.nodes.set([
        { id: 'a', title: 'A', position: { x: 3, y: 4 } },
        { id: 'b', title: 'B', position: { x: 36, y: 21 } },
      ]);
      await fixture.whenStable();
      const canvas = fixture.componentInstance.canvas();
      const moved = vi.fn<(moves: readonly CanvasMove[]) => void>();
      canvas.moved.subscribe(moved);
      const putBack = () =>
        element.querySelector<HTMLElement>('.f-node[data-cx-id=a]')!.style.transform;
      return { moved, putBack };
    }

    /** Drags `a`, and `b` with it, by `dx` and `dy`, as f-flow reports it. */
    function drag(dx: number, dy: number, options: PointerEventInit = {}) {
      const pointer = (type: string, x: number, y: number, more: PointerEventInit = {}) =>
        new PointerEvent(type, { bubbles: true, clientX: x, clientY: y, ...more });
      const node = element.querySelector('.f-node[data-cx-id=a]')!;
      node.dispatchEvent(pointer('pointerdown', 100, 100, { ctrlKey: true }));
      document.dispatchEvent(pointer('pointermove', 150, 150));
      document.dispatchEvent(pointer('pointerup', 150, 150, options));
      inside(FDraggableDirective).fMoveNodes.emit(
        new FMoveNodesEvent([
          { id: 'b', position: { x: 36 + dx, y: 21 + dy } },
          { id: 'a', position: { x: 3 + dx, y: 4 + dy } },
        ]),
      );
    }

    const positions = (moved: ReturnType<typeof vi.fn<(m: readonly CanvasMove[]) => void>>) =>
      Object.fromEntries(moved.mock.calls[0]![0].map(({ id, position }) => [id, position]));

    it.each([
      ['dense', { x: 55, y: 65 }],
      ['normal', { x: 50, y: 70 }],
      ['wide', { x: 60, y: 60 }],
    ] as const)(
      'puts the pressed element on a dot of the %s grid and moves the others as far',
      async (size, to) => {
        const { moved } = await setUp(size);

        drag(50.4, 61.2);

        expect(positions(moved)).toEqual({ a: to, b: { x: to.x + 33, y: to.y + 17 } });
      },
    );

    it('snaps while the grid is hidden', async () => {
      const { moved } = await setUp();
      TestBed.inject(GridPreference).setShown(false);

      drag(50, 60);

      expect(positions(moved)['a']).toEqual({ x: 50, y: 70 });
    });

    it('leaves the drag as it is when it is off', async () => {
      const { moved } = await setUp('normal', false);

      drag(50, 60);

      expect(positions(moved)['a']).toEqual({ x: 53, y: 64 });
    });

    it.each([
      [50, 60],
      [2, 1],
    ])('reports a drag by %d, %d as it is on an unsnapped canvas', async (dx, dy) => {
      const { moved } = await setUp();
      fixture.componentInstance.unsnapped.set(true);
      await fixture.whenStable();

      drag(dx, dy);

      expect(positions(moved)).toEqual({
        a: { x: 3 + dx, y: 4 + dy },
        b: { x: 36 + dx, y: 21 + dy },
      });
    });

    it('leaves the drag as it is when Alt is held at the release', async () => {
      const { moved } = await setUp();

      drag(50, 60, { altKey: true });

      expect(positions(moved)['a']).toEqual({ x: 53, y: 64 });
    });

    it('says of no move and puts back a drag that ends where the element was', async () => {
      const { moved, putBack } = await setUp();
      const before = putBack();

      drag(0, 0);
      await fixture.whenStable();

      expect(moved).not.toHaveBeenCalled();
      expect(putBack()).toBe(before);
    });

    it('says of no move when it snaps back to where the element was', async () => {
      const { moved } = await setUp();
      fixture.componentInstance.nodes.set([{ id: 'a', title: 'A', position: { x: 10, y: 10 } }]);
      await fixture.whenStable();
      const node = element.querySelector<HTMLElement>('.f-node[data-cx-id=a]')!;
      const before = node.style.transform;
      const pointer = (type: string, x: number) =>
        new PointerEvent(type, { bubbles: true, clientX: x, clientY: 100 });
      node.dispatchEvent(pointer('pointerdown', 100));
      document.dispatchEvent(pointer('pointermove', 106));
      document.dispatchEvent(pointer('pointerup', 106));
      // f-flow has placed the node there already.
      const dragged = fixture.debugElement.query(By.css('.f-node[data-cx-id=a]'));
      dragged.injector.get(FNodeDirective).applyPosition({ x: 16, y: 10 });
      await vi.waitFor(() => expect(node.style.transform).not.toBe(before));

      inside(FDraggableDirective).fMoveNodes.emit(
        new FMoveNodesEvent([{ id: 'a', position: { x: 16, y: 10 } }]),
      );
      await fixture.whenStable();

      expect(moved).not.toHaveBeenCalled();
      await vi.waitFor(() => expect(node.style.transform).toBe(before));
    });

    it('does not snap a move by keyboard', async () => {
      const { moved } = await setUp();

      inside(FDraggableDirective).fMoveNodes.emit(
        new FMoveNodesEvent([{ id: 'a', position: { x: 13, y: 4 } }]),
      );

      expect(positions(moved)['a']).toEqual({ x: 13, y: 4 });
    });
  });

  it('zooms in and out', () => {
    const zoom = inside(FZoomDirective);
    const zoomIn = vi.spyOn(zoom, 'zoomIn').mockImplementation(() => {});
    const zoomOut = vi.spyOn(zoom, 'zoomOut').mockImplementation(() => {});

    fixture.componentInstance.canvas().zoomIn();
    fixture.componentInstance.canvas().zoomOut();

    expect(zoomIn).toHaveBeenCalledOnce();
    expect(zoomOut).toHaveBeenCalledOnce();
  });

  /** A canvas of 1000×600. */
  function laidOut(): Canvas {
    const view = fixture.debugElement.query(By.directive(Canvas)).nativeElement as Element;
    vi.spyOn(view, 'getBoundingClientRect').mockReturnValue(
      DOMRect.fromRect({ width: 1000, height: 600 }),
    );
    return fixture.componentInstance.canvas();
  }

  it('sets the scale around the middle of the view', async () => {
    const canvas = laidOut();
    const flow = inside(FCanvasComponent);
    flow.transform.position = { x: 100, y: 40 };
    const middle = canvas.viewMiddle();

    canvas.setScale(2);

    expect(flow.getScale()).toBe(2);
    expect(canvas.viewMiddle()).toEqual(middle);
    await vi.waitFor(() => expect(canvas.scale()).toBe(2));
  });

  it('keeps a set scale within the limits of the canvas', async () => {
    const canvas = laidOut();

    canvas.setScale(0);
    await vi.waitFor(() => expect(canvas.scale()).toBe(0.05));
    canvas.setScale(7);
    await vi.waitFor(() => expect(canvas.scale()).toBe(2));
    const zoom = inside(FZoomDirective);
    expect([zoom.minimum, zoom.maximum]).toEqual([0.05, 2]);
  });

  it('says its scale after the wheel, a step of the toolbar and Fit', async () => {
    const canvas = laidOut();
    await vi.waitFor(() => expect(canvas.shown()).toBe(true));
    const flow = element.querySelector('f-flow')!;

    canvas.setScale(0.5);
    await vi.waitFor(() => expect(canvas.scale()).toBe(0.5));
    flow.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, bubbles: true, cancelable: true }));
    await vi.waitFor(() => expect(canvas.scale()).toBeGreaterThan(0.5));
    const wheeled = canvas.scale();
    canvas.zoomOut();
    await vi.waitFor(() => expect(canvas.scale()).toBeLessThan(wheeled));
    // jsdom measures no boxes; an empty diagram is fitted to the start view, at 100 %.
    canvas.fit(false);
    await vi.waitFor(() => expect(canvas.scale()).toBe(1));
  });

  /** A canvas of 1000 x 600 on a document that was left with this view. */
  async function comeBackTo(x: number, earlier: boolean): Promise<DocumentView> {
    const measure = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockReturnValue(new DOMRect(0, 0, 1000, 600));
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [DocumentView] });
    const view = TestBed.inject(DocumentView);
    view.viewport = { position: { x, y: 0 }, scale: 0.5 };
    view.earlier = earlier;
    fixture = TestBed.createComponent(TestHost);
    fixture.componentInstance.nodes.set([{ id: 'a', title: 'A', position: { x: 100, y: 100 } }]);
    await fixture.whenStable();
    await vi.waitFor(() => expect(fixture.componentInstance.canvas().shown()).toBe(true));
    measure.mockRestore();
    return view;
  }

  // The diagram of the layout reaches from x 100 to 960.
  it.each([
    ['shows a part of the diagram', -40, true, true],
    ['shows nothing of the diagram', -5000, true, false],
    ['shows nothing of the diagram but was left in this run', -5000, false, true],
  ])('takes a stored view that %s: %s', async (_, x, earlier, kept) => {
    const view = await comeBackTo(x, earlier);
    const canvas = fixture.componentInstance.canvas();

    expect(view.earlier).toBe(false);
    expect(canvas.toView({ x: 0, y: 0 }).x === x).toBe(kept);
    expect(view.live!()!.position.x === x).toBe(kept);
  });

  it('writes what it shows when it is left, and says so', async () => {
    const view = await comeBackTo(-40, false);
    const left = vi.fn<() => void>();
    view.left = left;
    fixture.componentInstance.canvas().setScale(1);
    view.viewport = null;

    fixture.destroy();

    expect(view.viewport).toMatchObject({ scale: 1 });
    expect(left).toHaveBeenCalledOnce();
    expect(view.live).toBeNull();
  });

  it('says the scale of a view it comes back to', async () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [DocumentView] });
    const view = TestBed.inject(DocumentView);
    view.viewport = { position: { x: 10, y: 20 }, scale: 0.4 };
    fixture = TestBed.createComponent(TestHost);
    await fixture.whenStable();

    await vi.waitFor(() => expect(fixture.componentInstance.canvas().scale()).toBe(0.4));
  });

  it('fits the diagram with room for the toolbar, at most at 100 %', async () => {
    await showTwoBoxes();
    const canvas = inside(FCanvasComponent);
    const fit = vi.spyOn(canvas, 'fitToScreen').mockImplementation(() => {});

    fixture.componentInstance.canvas().fit();

    expect(fit).toHaveBeenCalledWith({ x: 48, y: 160 }, true, true, 1);
  });

  it('tells the point of the diagram under a point of a panned and zoomed view', () => {
    const view = fixture.debugElement.query(By.directive(Canvas)).nativeElement as Element;
    vi.spyOn(view, 'getBoundingClientRect').mockReturnValue(
      DOMRect.fromRect({ x: 100, y: 50, width: 1000, height: 600 }),
    );
    const canvas = inside(FCanvasComponent);
    canvas.setScale(2);
    canvas.transform.position = { x: 30, y: 20 };
    canvas.transform.scaledPosition = { x: 10, y: 5 };

    expect(fixture.componentInstance.canvas().toCanvas(340, 275)).toEqual({ x: 100, y: 100 });
  });

  it('fits the diagram below a panel at the top that reaches below half of the canvas', async () => {
    await showTwoBoxes();
    const canvas = fixture.debugElement.query(By.directive(Canvas));
    vi.spyOn(canvas.nativeElement as Element, 'getBoundingClientRect').mockReturnValue(
      DOMRect.fromRect({ width: 1000, height: 600 }),
    );
    const card = document.createElement('div');
    vi.spyOn(card, 'getBoundingClientRect').mockReturnValue(
      DOMRect.fromRect({ width: 1000, height: 392 }),
    );
    canvas.injector.get(CanvasControls).cover(card);
    const flow = inside(FCanvasComponent);
    const fit = vi.spyOn(flow, 'fitToScreen');

    fixture.componentInstance.canvas().fit(false);

    const top = Math.min(...fixture.componentInstance.nodes().map(({ position }) => position.y));
    expect(flow.transform.position.y + top * flow.getScale()).toBeGreaterThanOrEqual(400);
    expect(fit).not.toHaveBeenCalled();
  });

  it('says whether a panel makes the fitted diagram smaller, and ignores those not kept clear', async () => {
    await showTwoBoxes();
    const canvas = fixture.debugElement.query(By.directive(Canvas));
    vi.spyOn(canvas.nativeElement as Element, 'getBoundingClientRect').mockReturnValue(
      DOMRect.fromRect({ width: 1000, height: 600 }),
    );
    const panel = (width: number, height: number) => {
      const element = document.createElement('div');
      vi.spyOn(element, 'getBoundingClientRect').mockReturnValue(
        DOMRect.fromRect({ width, height }),
      );
      return element;
    };
    const controls = canvas.injector.get(CanvasControls);
    const low = panel(1000, 590);
    const aside = panel(900, 600);
    controls.cover(aside, false);

    expect(controls.keptClear()).toEqual([]);

    controls.cover(low);
    // The boxes have no size in jsdom, so only the panels and the room decide.
    const measured = fixture.componentInstance.canvas() as unknown as {
      diagramSize(): { width: number; height: number };
    };
    vi.spyOn(measured, 'diagramSize').mockReturnValue({ width: 500, height: 300 });

    expect(fixture.componentInstance.canvas().shrinks(low)).toBe(true);
    expect(fixture.componentInstance.canvas().shrinks(aside)).toBe(false);
  });

  describe('reveal', () => {
    const box = (x: number, y: number, width: number, height: number) =>
      DOMRect.fromRect({ x, y, width, height });

    /** A canvas of 1000×600 with a panel over its right 300 px. */
    function underPanel(panel = box(700, 0, 300, 600)): FCanvasComponent {
      const canvas = fixture.debugElement.query(By.directive(Canvas));
      vi.spyOn(canvas.nativeElement as Element, 'getBoundingClientRect').mockReturnValue(
        box(0, 0, 1000, 600),
      );
      const aside = document.createElement('aside');
      vi.spyOn(aside, 'getBoundingClientRect').mockReturnValue(panel);
      canvas.injector.get(CanvasControls).cover(aside);
      return inside(FCanvasComponent);
    }

    it('leaves the view when the element is beside the panel', () => {
      const canvas = underPanel();

      fixture.componentInstance.canvas().reveal({ x: 100, y: 100, width: 160, height: 80 }, false);

      expect(canvas.transform.position).toEqual({ x: 0, y: 0 });
    });

    it('centers an element the panel hides beside the panel', () => {
      const canvas = underPanel();

      fixture.componentInstance.canvas().reveal({ x: 800, y: 100, width: 160, height: 80 }, false);

      expect(canvas.transform.position).toEqual({ x: 350 - 880, y: 300 - 140 });
    });

    it('keeps clear of panels at other sides too', () => {
      const canvas = underPanel();
      const toolbar = document.createElement('div');
      vi.spyOn(toolbar, 'getBoundingClientRect').mockReturnValue(box(0, 500, 700, 100));
      fixture.debugElement.query(By.directive(Canvas)).injector.get(CanvasControls).cover(toolbar);

      fixture.componentInstance.canvas().reveal({ x: 100, y: 550, width: 160, height: 80 }, false);

      expect(canvas.transform.position).toEqual({ x: 350 - 180, y: 250 - 590 });
    });

    it('keeps clear of a panel at the top, as the card with the details', () => {
      const canvas = underPanel();
      const card = document.createElement('div');
      vi.spyOn(card, 'getBoundingClientRect').mockReturnValue(box(0, 0, 700, 100));
      fixture.debugElement.query(By.directive(Canvas)).injector.get(CanvasControls).cover(card);

      fixture.componentInstance.canvas().reveal({ x: 100, y: 50, width: 160, height: 80 }, false);

      expect(canvas.transform.position).toEqual({ x: 350 - 180, y: 350 - 90 });
    });

    it('uses the whole width when the panel leaves too little room', () => {
      const canvas = underPanel(box(100, 0, 900, 600));

      fixture.componentInstance.canvas().reveal({ x: 800, y: 100, width: 160, height: 80 }, false);

      expect(canvas.transform.position).toEqual({ x: 500 - 880, y: 300 - 140 });
    });

    it('shows the top left corner of an element larger than the view', () => {
      const canvas = underPanel();

      fixture.componentInstance
        .canvas()
        .reveal({ x: 800, y: 100, width: 1600, height: 900 }, false);

      expect(canvas.transform.position).toEqual({ x: -800, y: -100 });
    });

    it('brings a group reached with the keyboard into view', async () => {
      fixture.componentInstance.groups.set([
        { id: 'g', position: { x: 800, y: 100 }, size: { width: 160, height: 80 } },
      ]);
      await fixture.whenStable();
      // The first fit comes first, as in the browser.
      await vi.waitFor(() => expect(fixture.componentInstance.canvas().shown()).toBe(true));
      const canvas = underPanel();
      canvas.transform.position = { x: 0, y: 0 };

      element.querySelector<HTMLElement>('.f-group')!.focus();

      await vi.waitFor(() => expect(canvas.transform.position).toEqual({ x: -530, y: 160 }));
    });

    const view = () => fixture.componentInstance.canvas();
    const select = (...ids: string[]) =>
      fixture.debugElement.query(By.directive(Canvas)).injector.get(Selection).set(ids);
    /** Whether the element of {@link LAYOUT} is in the view of {@link underPanel}, beside it. */
    const beside = (id: string) => {
      const { x, y, width, height } = LAYOUT.elements.get(id)!;
      const from = view().toView({ x, y });
      const to = view().toView({ x: x + width, y: y + height });
      return from.x >= 0 && from.y >= 0 && to.x <= 700 && to.y <= 600;
    };

    it('shows all selected elements beside the panel', () => {
      const canvas = underPanel();
      canvas.setScale(3);
      select('near', 'far', 'gone');

      view().fitSelection(false);

      expect(canvas.getScale()).toBeLessThan(1);
      expect(canvas.getScale()).toBeGreaterThan(0.5);
      expect([beside('near'), beside('far')]).toEqual([true, true]);
    });

    it('zooms to a small selection at most to 100 %', () => {
      const canvas = underPanel();
      canvas.setScale(0.1);
      select('far');

      view().fitSelection(false);

      expect(canvas.getScale()).toBe(1);
      expect(beside('far')).toBe(true);
    });

    it.each([[[]], [['gone']]])('leaves the view for the selection %j', (ids) => {
      const canvas = underPanel();
      canvas.setScale(0.1);
      select(...ids);

      view().fitSelection(false);

      expect(canvas.getScale()).toBe(0.1);
      expect(canvas.transform.position).toEqual({ x: 0, y: 0 });
    });

    it('zooms in to the least zoom asked for, also when the element is visible', () => {
      const canvas = underPanel();
      canvas.setScale(0.1);

      view().reveal(LAYOUT.elements.get('far')!, false, false, 0.75);

      expect(canvas.getScale()).toBe(0.75);
      expect(beside('far')).toBe(true);
    });

    it('keeps a zoom larger than the least one asked for', () => {
      const canvas = underPanel();
      canvas.setScale(0.9);

      view().reveal(LAYOUT.elements.get('near')!, false, false, 0.75);

      expect(canvas.getScale()).toBe(0.9);
      expect(canvas.transform.position).toEqual({ x: 0, y: 0 });
    });

    it('shows the top left corner of an element too large for the least zoom', () => {
      const canvas = underPanel();
      canvas.setScale(0.1);

      view().reveal({ x: 800, y: 100, width: 1600, height: 900 }, false, false, 0.75);

      expect(canvas.getScale()).toBe(0.75);
      expect(canvas.transform.position).toEqual({ x: -600, y: -75 });
    });

    it('keeps the zoom when none is asked for', () => {
      const canvas = underPanel();
      canvas.setScale(0.1);

      view().reveal(LAYOUT.elements.get('far')!, false);

      expect(canvas.getScale()).toBe(0.1);
    });

    describe('selection', () => {
      let frames: FrameRequestCallback[];
      let canvas: FCanvasComponent;
      const at = () => canvas.transform.position;
      const selection = () =>
        fixture.debugElement.query(By.directive(Canvas)).injector.get(Selection);
      const drawFrames = () => {
        while (frames.length) frames.shift()!(0);
      };
      const flowSelects = (id: string) =>
        inside(FDraggableDirective).fSelectionChange.emit(new FSelectionChangeEvent([id], [], []));
      const input = (type: string, init: KeyboardEventInit = { key: 'x' }) =>
        element
          .querySelector('f-flow')!
          .dispatchEvent(new KeyboardEvent(type, { bubbles: true, ...init }));
      function reducedMotion(matches: boolean): void {
        vi.stubGlobal('matchMedia', () => ({ matches }));
      }

      beforeEach(async () => {
        canvas = underPanel();
        // Drawn: f-flow does not report that in jsdom by itself.
        inside(FFlowComponent).fFullRendered.emit('flow');
        await fixture.whenStable();
        frames = [];
        vi.stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => frames.push(frame));
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      });

      afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
      });

      async function selectElsewhere(...ids: string[]): Promise<void> {
        selection().set(ids);
        TestBed.tick();
        drawFrames();
      }

      /** A click, or a drag when it ends elsewhere, that selects the element. */
      function press(id: string, to = 0): void {
        const flow = element.querySelector('f-flow')!;
        flow.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 0 }));
        flowSelects(id);
        flow.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, clientX: to }));
        TestBed.tick();
        drawFrames();
      }

      /** The panel of {@link underPanel}, as one that a selection opens. */
      function opensWithSelection(): HTMLElement {
        const controls = fixture.debugElement
          .query(By.directive(Canvas))
          .injector.get(CanvasControls);
        const panel = document.createElement('aside');
        vi.spyOn(panel, 'getBoundingClientRect').mockReturnValue(box(700, 0, 300, 600));
        controls.cover(panel, true, true);
        return panel;
      }

      /** An event of the pointer on the canvas, at this place of the window. */
      const pointer = (type: string, clientX: number, clientY = 0) =>
        element
          .querySelector('f-flow')!
          .dispatchEvent(new MouseEvent(type, { bubbles: true, clientX, clientY }));

      /** A click at a point under the panel. */
      function clickUnderPanel(): void {
        pointer('pointerdown', 750, 100);
        flowSelects('far');
        pointer('pointerup', 750, 100);
        TestBed.tick();
        drawFrames();
      }

      it('shows a clicked element that the panel it opens would cover', () => {
        opensWithSelection();

        press('far');
        vi.advanceTimersByTime(499);
        // A second click may still come: nothing moves yet.
        expect(at()).toEqual({ x: 0, y: 0 });
        vi.advanceTimersByTime(1);

        expect(at()).toEqual({ x: -530, y: 160 });
      });

      it('waits for a second press that still holds before it moves the view', () => {
        opensWithSelection();

        press('far');
        pointer('pointerdown', 0);
        vi.advanceTimersByTime(500);
        expect(at()).toEqual({ x: 0, y: 0 });
        pointer('pointerup', 0);

        expect(at()).toEqual({ x: -530, y: 160 });
      });

      it('lets a second press at the clicked point through the panel, for a while', () => {
        const panel = opensWithSelection();

        clickUnderPanel();
        expect(panel.style.pointerEvents).toBe('none');
        vi.advanceTimersByTime(500);

        expect(panel.style.pointerEvents).toBe('');
      });

      it.each(['pointermove', 'pointerdown'])(
        'gives the panel its presses back at a %s elsewhere',
        (type) => {
          const panel = opensWithSelection();

          clickUnderPanel();
          pointer(type, 752, 100);
          expect(panel.style.pointerEvents).toBe('none');
          pointer(type, 800, 100);

          expect(panel.style.pointerEvents).toBe('');
        },
      );

      it('leaves the view at a click beside that panel, and after a drag under it', () => {
        opensWithSelection();

        press('near');
        press('far', 100);
        vi.advanceTimersByTime(500);

        expect(at()).toEqual({ x: 0, y: 0 });
      });

      it('leaves the view at a click under a panel that is there anyway', () => {
        press('far');

        expect(at()).toEqual({ x: 0, y: 0 });
      });

      it('brings an element selected elsewhere into the free area, with a movement', async () => {
        const animate = vi.spyOn(canvas, 'redrawWithAnimation');

        await selectElsewhere('far');

        expect(at()).toEqual({ x: -530, y: 160 });
        expect(animate).toHaveBeenCalled();
      });

      it('moves without animation where motion is to be reduced', async () => {
        reducedMotion(true);
        const animate = vi.spyOn(canvas, 'redrawWithAnimation');

        await selectElsewhere('far');

        expect(at()).toEqual({ x: -530, y: 160 });
        expect(animate).not.toHaveBeenCalled();
      });

      it('does not animate when the model changed together with the selection', async () => {
        const animate = vi.spyOn(canvas, 'redrawWithAnimation');

        model.set({});
        await selectElsewhere('far');

        expect(at()).toEqual({ x: -530, y: 160 });
        expect(animate).not.toHaveBeenCalled();
      });

      it('animates again once a change has been drawn', async () => {
        const animate = vi.spyOn(canvas, 'redrawWithAnimation');
        model.set({});
        TestBed.tick();
        drawFrames();

        await selectElsewhere('far');

        expect(animate).toHaveBeenCalled();
      });

      it('leaves the view for one that is completely visible', async () => {
        await selectElsewhere('near');

        expect(at()).toEqual({ x: 0, y: 0 });
      });

      it('leaves the view when several are selected at once', async () => {
        await selectElsewhere('far', 'g');

        expect(at()).toEqual({ x: 0, y: 0 });
      });

      it('brings an element selected with the keyboard into view', () => {
        input('keydown');
        flowSelects('far');
        drawFrames();

        expect(at()).toEqual({ x: -530, y: 160 });
      });

      it('never moves for a click', () => {
        input('keydown');
        input('pointerdown');
        flowSelects('far');
        TestBed.tick();
        drawFrames();

        expect(at()).toEqual({ x: 0, y: 0 });
      });
    });

    it('waits two frames for an element that was just added, and does not animate', () => {
      const frames: FrameRequestCallback[] = [];
      vi.stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => frames.push(frame));
      const canvas = underPanel();
      const animate = vi.spyOn(canvas, 'redrawWithAnimation');

      fixture.componentInstance
        .canvas()
        .revealWhenDrawn({ x: 800, y: 100, width: 160, height: 80 });
      frames.shift()!(0);
      expect(canvas.transform.position).toEqual({ x: 0, y: 0 });
      frames.shift()!(0);

      expect(canvas.transform.position).toEqual({ x: -530, y: 160 });
      expect(animate).not.toHaveBeenCalled();
      vi.unstubAllGlobals();
    });
  });

  it.each<[string, (canvas: Canvas) => void]>([
    ['fit', (canvas) => canvas.fitWhenDrawn()],
    ['reveal', (canvas) => canvas.revealWhenDrawn({ x: 800, y: 100, width: 160, height: 80 })],
  ])('does not %s once drawn when it was destroyed before', async (method, start) => {
    await showTwoBoxes();
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => frames.push(frame));
    onTestFinished(() => void vi.unstubAllGlobals());
    const canvas = fixture.componentInstance.canvas();
    const move = vi.spyOn(canvas, method as 'fit' | 'reveal');

    start(canvas);
    expect(frames).toHaveLength(1);
    fixture.destroy();
    while (frames.length > 0) frames.shift()!(0);

    expect(move).not.toHaveBeenCalled();
  });

  it('goes back to the start view when there is nothing to fit', () => {
    const canvas = inside(FCanvasComponent);
    const fit = vi.spyOn(canvas, 'fitToScreen');
    canvas.setScale(1.5);
    canvas.transform.position = { x: 120, y: 80 };

    fixture.componentInstance.canvas().fit(false);

    expect(canvas.getScale()).toBe(1);
    expect(canvas.getPosition()).toEqual({ x: 0, y: 0 });
    expect(canvas.hostElement.style.transform).toBe('matrix(1, 0, 0, 1, 0, 0)');
    expect(fit).not.toHaveBeenCalled();
  });
});

describe('Canvas context menu', () => {
  let fixture: ComponentFixture<TestHost>;
  let element: HTMLElement;
  let selection: Selection;
  const opened: CanvasMenuRequest[] = [];
  let load: () => Promise<Type<CanvasMenu>>;

  @Component({ template: '', changeDetection: ChangeDetectionStrategy.OnPush })
  class FakeMenu implements CanvasMenu {
    async open(request: CanvasMenuRequest): Promise<void> {
      opened.push(request);
    }
  }

  const actions: CanvasMenuActions = {
    clipboard: {
      canCopy: () => true,
      copyWith: async () => {},
      cutWith: async () => {},
      duplicate: () => {},
      pasteFrom: () => {},
    },
    canRename: () => true,
    rename: () => {},
  };

  beforeEach(async () => {
    opened.length = 0;
    setNotice.mockClear();
    load = async () => FakeMenu;
    TestBed.configureTestingModule({
      providers: [{ provide: CONTEXT_MENU, useValue: () => load() }],
    });
    fixture = TestBed.createComponent(TestHost);
    element = fixture.nativeElement;
    document.body.append(element);
    fixture.componentInstance.menu.set(actions);
    fixture.componentInstance.nodes.set([
      { id: 'near', title: 'Order', position: { x: 100, y: 100 } },
      { id: 'far', title: 'Item', position: { x: 800, y: 100 } },
    ]);
    await fixture.whenStable();
    selection = fixture.debugElement.query(By.directive(Canvas)).injector.get(Selection);
  });

  afterEach(() => element.remove());

  const loaded = () => new Promise((resolve) => setTimeout(resolve, 20));
  const flow = () => element.querySelector<HTMLElement>('f-flow')!;
  const node = (id: string) => element.querySelector<HTMLElement>(`[data-cx-id="${id}"]`)!;
  const rightClick = async (target: Element) => {
    const event = new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
      clientX: 30,
      clientY: 40,
    });
    target.dispatchEvent(event);
    await loaded();
    return event;
  };
  const press = async (target: Element, init: KeyboardEventInit) => {
    const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
    target.dispatchEvent(event);
    await loaded();
    return event;
  };

  it('opens on an element, which gets selected', async () => {
    selection.set(['far']);
    const event = await rightClick(node('near').querySelector('.title')!);

    expect(event.defaultPrevented).toBe(true);
    expect(selection.ids()).toEqual(['near']);
    expect(opened.map(({ on, point }) => [on, point])).toEqual([['element', { x: 30, y: 40 }]]);
    expect(opened[0]!.returnFocus).toBe(flow());
  });

  it('keeps a selection of several that holds the element', async () => {
    selection.set(['far', 'near']);
    await rightClick(node('near'));

    expect(selection.ids()).toEqual(['far', 'near']);
  });

  it('opens on the empty canvas, without a selection', async () => {
    selection.set(['far']);
    await rightClick(flow());

    expect(selection.ids()).toEqual([]);
    expect(opened.map(({ on }) => on)).toEqual(['canvas']);
  });

  it('leaves a text field its menu of the system', async () => {
    const field = document.createElement('textarea');
    node('near').append(field);

    expect((await rightClick(field)).defaultPrevented).toBe(false);
    expect((await press(field, { key: 'F10', shiftKey: true })).defaultPrevented).toBe(false);
    expect(opened).toEqual([]);
  });

  it('keeps the menu of the system without actions of a kind', async () => {
    fixture.componentInstance.menu.set(undefined);
    await fixture.whenStable();

    expect((await rightClick(node('near'))).defaultPrevented).toBe(false);
    expect((await press(flow(), { key: 'ContextMenu' })).defaultPrevented).toBe(false);
    expect(opened).toEqual([]);
  });

  it('opens for the selection with Shift+F10 and the menu key', async () => {
    selection.set(['near']);
    expect((await press(flow(), { key: 'F10', shiftKey: true })).defaultPrevented).toBe(true);
    selection.clear();
    await press(document.body, { key: 'ContextMenu' });

    expect(opened.map(({ on }) => on)).toEqual(['element', 'canvas']);
  });

  it('does not open for other keys, or keys outside of the diagram', async () => {
    const outside = document.createElement('button');
    document.body.append(outside);

    await press(flow(), { key: 'F10' });
    await press(outside, { key: 'ContextMenu' });
    outside.remove();

    expect(opened).toEqual([]);
  });

  /** The menu key on Windows: the browser asks for its menu once the key is released. */
  const releaseMenuKey = (on: Element) => {
    const keyup = new KeyboardEvent('keyup', {
      bubbles: true,
      cancelable: true,
      key: 'ContextMenu',
    });
    const menu = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    on.dispatchEvent(keyup);
    on.dispatchEvent(menu);
    return [keyup.defaultPrevented, menu.defaultPrevented];
  };

  it('holds off the menu of the system after the menu key, outside of the canvas', async () => {
    const entry = document.createElement('button');
    document.body.append(entry);
    onTestFinished(() => entry.remove());
    await press(flow(), { key: 'ContextMenu' });

    expect(releaseMenuKey(entry)).toEqual([true, true]);
    await loaded();
    expect((await rightClick(entry)).defaultPrevented).toBe(false);
  });

  it('keeps the menu of the selection when the menu key is released in the diagram', async () => {
    selection.set(['near']);
    await press(flow(), { key: 'ContextMenu' });

    expect(releaseMenuKey(flow())).toEqual([true, true]);
    await loaded();
    expect(selection.ids()).toEqual(['near']);
    expect(opened.map(({ on }) => on)).toEqual(['element']);
  });

  it.each<[string, () => Event]>([
    ['a press of the pointer', () => new PointerEvent('pointerdown', { bubbles: true })],
    ['another key', () => new KeyboardEvent('keydown', { bubbles: true, key: 'a' })],
  ])('takes a right click again after %s', async (_, input) => {
    await press(flow(), { key: 'F10', shiftKey: true });
    flow().dispatchEvent(input());

    await rightClick(flow());

    expect(opened).toHaveLength(2);
  });

  it('opens the menu of the canvas on a line that cannot be selected', async () => {
    fixture.componentInstance.connections.set([
      { id: 'message:line', sourceId: 'near', targetId: 'far', route: 'straight' },
    ]);
    await fixture.whenStable();
    selection.set(['near']);

    await rightClick(element.querySelector('f-connection path')!);

    expect(selection.ids()).toEqual([]);
    expect(opened.map(({ on }) => on)).toEqual(['canvas']);
  });

  it('says that the menu could not be loaded, and loads it the next time', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    load = () => Promise.reject(new Error('offline'));
    await rightClick(flow());

    expect(setNotice).toHaveBeenCalledWith(expect.stringContaining('could not be loaded'));
    load = async () => FakeMenu;
    await rightClick(flow());
    expect(opened).toHaveLength(1);
    vi.restoreAllMocks();
  });
});
