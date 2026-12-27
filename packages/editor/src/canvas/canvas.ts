import { NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  booleanAttribute,
  Component,
  computed,
  contentChild,
  DestroyRef,
  effect,
  ElementRef,
  HostAttributeToken,
  inject,
  Injector,
  input,
  OnDestroy,
  output,
  signal,
  Type,
  viewChild,
  viewChildren,
  ViewContainerRef,
  ViewEncapsulation,
} from '@angular/core';
import {
  EFConnectionBehavior,
  EFConnectionConnectableSide,
  EFConnectionType,
  EFMarkerType,
  F_A11Y_CONFIG,
  F_CONNECTION_BUILDERS,
  FCanvasComponent,
  FChannelHub,
  FConnectionComponent,
  FCreateConnectionEvent,
  FCreateConnectionSession,
  FDeleteSelectedEvent,
  FFlowComponent,
  FFlowModule,
  FMediator,
  FMoveNodesEvent,
  FReassignConnectionEvent,
  FSelectionChangeEvent,
  FZoomDirective,
  ListenConnectionsChangesRequest,
  mergeA11yConfig,
  provideFFlow,
  SelectRequest,
  takeOne,
  withA11y,
} from '@foblex/flow';
import { type Rect, unionRects } from '@gravionlabs/cartouche-format';
import { DocumentStore } from '../documents/document-store';
import { loadChunk } from '../documents/load-reader';
import { DocumentFindings } from '../documents/findings';
import { DocumentView, SHOWN_ELEMENTS, Selection, Viewport } from '../documents/view-state';
import { isTextEntry } from '../shortcuts/shortcuts';
import { CanvasControls, ZOOM_LIMITS } from './canvas-controls';
import {
  CanvasConnection,
  CanvasDrag,
  CanvasGroup,
  CanvasLineText,
  CanvasLineTextClick,
  CanvasLink,
  CanvasMarker,
  CanvasMove,
  CanvasNode,
  CanvasPoint,
  CanvasRelink,
} from './canvas-model';
import { CanvasMenu, CanvasMenuActions, CONTEXT_MENU } from './canvas-menu';
import { CoversCanvas } from './covers-canvas';
import {
  CanvasGroupTemplate,
  CanvasLineFieldTemplate,
  CanvasNodeTemplate,
} from './canvas-node-template';
import { alongRoute, ROUTED, routedBuilder, sideOf } from './connection-lines';
import { fitAround, fitPadding, inTheWay } from './fit-padding';
import { freeArea, nearestFree, shrinkToFree } from './free-area';
import { GridPreference } from './grid-preference';
import { ViewMode } from './view-mode';

/** The radius of the corners of a line with a path. */
const CORNER = 8;

/** A press that ends farther from where it began, in px, is a drag and not a click. */
const CLICK_SLOP = 4;

/** Within this time, in ms, a second click makes a double click of the first. */
const DOUBLE_CLICK_TIME = 500;

/** Held with a click; they select nothing themselves. */
const MODIFIERS = new Set(['Alt', 'AltGraph', 'Control', 'Meta', 'Shift']);

/** A point of a node where a line ends: a connector of its own, so that lines do not share one. */
interface Anchor extends CanvasPoint {
  readonly id: string;
  readonly type: 'source' | 'target';
}

/**
 * Arrows, Space to move, Delete and select all. The zoom keys of f-flow stay off: the toolbar
 * listens for those of the list of shortcuts, and both would zoom twice.
 */
const A11Y = { coarseMoveStep: 50, keys: { zoomIn: [], zoomOut: [], zoomReset: [] } };

/**
 * On Windows, Chromium asks for its menu when the menu key is released, also after a cancelled
 * keydown, and of whatever has the focus by then: an entry of the menu, or the diagram while the menu
 * loads. This cancels the release and takes that one `contextmenu` before anything hears of it. A
 * press of the pointer or of another key ends it, and so does the release. Returns how to end it.
 */
function holdOffSystemMenu(document: Document, key: string): () => void {
  const over = new AbortController();
  const options = { capture: true, signal: over.signal };
  const release = () => over.abort();
  document.addEventListener(
    'contextmenu',
    (event) => {
      event.preventDefault();
      event.stopImmediatePropagation();
      release();
    },
    options,
  );
  document.addEventListener(
    'keyup',
    (event) => {
      if (event.key !== key) return;
      event.preventDefault();
      // The browser's menu, if it still comes, does so before the next task.
      setTimeout(release);
    },
    options,
  );
  document.addEventListener('pointerdown', release, options);
  document.addEventListener(
    'keydown',
    (event) => {
      if (!event.repeat) release();
    },
    options,
  );
  return release;
}

/**
 * The drawing area: a grid that pans (drag) and zooms (wheel, pinch, toolbar), with the nodes and
 * connections it is given. It fills its parent and knows no kind of diagram. Nodes and groups can
 * be dragged and, with the keyboard, reached, grabbed (Space, unless `fixedByKeys`) and moved; it
 * only reports the move.
 *
 * The grid is as {@link GridPreference} says. With snapping on, a drag with the pointer ends with the
 * pressed element on a dot of the grid and all dragged ones moved by the same distance, unless `Alt`
 * is held at the release or the canvas is `unsnapped`.
 *
 * An element selected from elsewhere or with the keyboard is brought into view. A click moves the
 * canvas only when the panel that the selection opens would cover the element.
 *
 * In the injector of a document it keeps zoom, position and selection there, and comes back as it
 * was left. It marks the elements the document has findings about.
 *
 * A drag of nodes and groups is reported while it goes on, and Escape ends it without a move. Escape
 * also gives up a line that is being drawn or an end that is being moved with the pointer.
 *
 * A double click on a text of a line is reported, and `editedText` puts the field of the `cxLineField`
 * template in the place of one.
 *
 * With `menu`, a right click, Shift+F10 or the menu key opens the context menu, on an element,
 * which gets selected unless it is, or on the empty canvas. Text fields keep that of the system.
 *
 * The canvas changes nothing itself; it says what was moved and what is to be removed. The same
 * with lines: on a `connectable` canvas, one drawn from the dot of a node to another node (or with
 * the key `c`), or an end of a selected one dragged elsewhere, is only reported. Only there do Ctrl
 * or Cmd with an arrow follow a line; an arrow with Alt is never a step of the canvas.
 */
@Component({
  selector: 'cx-canvas',
  imports: [CoversCanvas, FFlowModule, NgTemplateOutlet],
  templateUrl: './canvas.html',
  styleUrls: ['./canvas.css', './canvas-lines.css'],
  host: {
    '[class.cx-no-grid]': '!grid.shown()',
    '[class.cx-view-mode]': 'viewMode.on()',
    '(pointerdown)': 'onPointerDown($event)',
    '(contextmenu)': 'onContextMenu($event)',
    '(document:keydown)': 'onMenuKey($event)',
    '(document:pointerup)': 'onPointerEnd($event)',
    '(document:pointercancel)': 'onPointerEnd($event)',
  },
  // The styles reach the elements f-flow draws; every rule starts with `cx-canvas`.
  encapsulation: ViewEncapsulation.None,
  providers: [
    // The keyboard layer is off in f-flow unless asked for.
    provideFFlow(withA11y(A11Y)),
    {
      // Drawing a line with the keyboard only where the canvas is `connectable`, and picking a
      // node up only where it is not `fixedByKeys`.
      provide: F_A11Y_CONFIG,
      useFactory: () => {
        const attribute = (name: string) =>
          inject(new HostAttributeToken(name), { optional: true }) !== null;
        return mergeA11yConfig({
          ...A11Y,
          keys: {
            ...A11Y.keys,
            ...(attribute('connectable') ? {} : { connect: [] }),
            ...(attribute('fixedByKeys') ? { grab: [] } : {}),
          },
        });
      },
    },
    { provide: F_CONNECTION_BUILDERS, useValue: { [ROUTED]: routedBuilder(CORNER) } },
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Canvas implements OnDestroy {
  readonly nodes = input<readonly CanvasNode[]>([]);
  readonly connections = input<readonly CanvasConnection[]>([]);
  readonly groups = input<readonly CanvasGroup[]>([]);
  /** The ends of lines the connections name. */
  readonly markers = input<Readonly<Record<string, CanvasMarker>>>({});
  /** Nodes show a dot to draw a line from. Written as an attribute, not bound. */
  readonly connectable = input(false, { transform: booleanAttribute });
  /** The keyboard picks up no node or group, only a pointer drags them. Written as an attribute. */
  readonly fixedByKeys = input(false, { transform: booleanAttribute });
  /** The elements have no free positions, so a drag never snaps to the grid. Written as an attribute. */
  readonly unsnapped = input(false, { transform: booleanAttribute });
  /** The name of the drawing area for screen readers. */
  readonly label = input('Diagram');

  /** What the context menu does with the elements; without it there is no menu of its own. */
  readonly menu = input<CanvasMenuActions>();
  /**
   * The text of a line that is being edited: the `cxLineField` template stands in its place, in the
   * middle of the line when the line has no text of that key.
   */
  readonly editedText = input<CanvasLineText>();

  /** Nodes and groups were dragged or moved with the keyboard, all of one gesture at once. */
  readonly moved = output<readonly CanvasMove[]>();
  /** Nodes or groups are being dragged with the pointer; `undefined` once that is over. */
  readonly draggedOver = output<CanvasDrag | undefined>();
  /** A line was drawn from a node to a node. */
  readonly connectRequested = output<CanvasLink>();
  /** An end of a connection was dragged to another node. */
  readonly relinked = output<CanvasRelink>();
  /** The delete key was pressed; the ids of the selected elements. */
  readonly deleteRequested = output<readonly string[]>();
  /** A text of a line was double-clicked. */
  readonly textDoubleClicked = output<CanvasLineTextClick>();
  /** The diagram is drawn and about to be shown for the first time by this canvas. */
  readonly showing = output<void>();

  protected readonly nodeTemplate = contentChild(CanvasNodeTemplate);
  protected readonly groupTemplate = contentChild(CanvasGroupTemplate);
  protected readonly lineField = contentChild(CanvasLineFieldTemplate);
  protected readonly portNodes = computed(() => this.nodes().filter((node) => node.ports));
  protected readonly plainNodes = computed(() => this.nodes().filter((node) => !node.ports));
  /** Only from the dot of a node; a drag anywhere else on a node moves it. */
  protected readonly startsAtDot = (event: Event) =>
    (event.target as Element).closest('.cx-dot') !== null;
  protected readonly noWaypoints = () => false;
  protected readonly end = EFMarkerType.END;
  protected readonly limits = ZOOM_LIMITS;

  /** The number of drags that were given up, after which everything is put back. */
  private readonly restores = signal(0);
  /** Copies: f-flow takes a position again only as another object, as after a drag given up. */
  protected readonly positions = computed(() => {
    this.restores();
    return new Map(
      [...this.nodes(), ...this.groups()].map(({ id, position }) => [id, { ...position }]),
    );
  });

  /** The connections with what the template needs of them. */
  protected readonly lines = computed(() => {
    this.restores();
    const edited = this.editedText();
    return this.connections().map((connection) => {
      const { id, sourceId, targetId, path, route, sides } = connection;
      const markers = this.markers();
      const end = (name: string | undefined) =>
        name !== undefined && markers[name] ? { name, ...markers[name] } : undefined;
      // Without a path there is nothing to measure along: the texts sit in the middle.
      const editedKey = edited?.lineId === id ? edited.key : undefined;
      const place = (position: number, dx: number, dy: number) => ({
        position,
        transform: `translate(${dx}px, ${dy}px) translate(-50%, -50%)`,
      });
      const texts = (connection.texts ?? []).map((text) => {
        const { position, dx, dy } = path
          ? alongRoute(path, text.position)
          : { position: 0.5, dx: 0, dy: 0 };
        return { ...text, ...place(position, dx, dy), edited: text.key === editedKey };
      });
      // A line without that text gets the field in its middle.
      if (editedKey !== undefined && !texts.some((text) => text.edited)) {
        texts.push({ key: editedKey, text: '', ...place(0.5, 0, 0), edited: true });
      }
      const common = {
        ...connection,
        texts,
        start: end(connection.startMarker),
        finish: end(connection.endMarker),
      };
      if (!path) {
        return {
          ...common,
          source: sourceId,
          target: targetId,
          type: route === 'segment' ? EFConnectionType.SEGMENT : EFConnectionType.STRAIGHT,
          behavior: route ? EFConnectionBehavior.FIXED_CENTER : EFConnectionBehavior.FLOATING,
          sourceSide: sides?.source ?? EFConnectionConnectableSide.DEFAULT,
          targetSide: sides?.target ?? EFConnectionConnectableSide.DEFAULT,
          radius: 6,
          unselectable: !!route || !!connection.unselectable,
          waypoints: undefined,
        };
      }
      return {
        ...common,
        source: anchorId(id, 'source', sourceId),
        target: anchorId(id, 'target', targetId),
        type: ROUTED,
        behavior: EFConnectionBehavior.FIXED_CENTER,
        sourceSide: sideOf(path[0]!, path[1]!),
        targetSide: sideOf(path[path.length - 1]!, path[path.length - 2]!),
        radius: CORNER,
        unselectable: !!connection.unselectable,
        waypoints: path.map(({ x, y }) => ({ x, y })),
      };
    });
  });

  /** What lines can end at. */
  private readonly ends = computed(() => [
    ...this.nodes(),
    ...this.groups().filter((group) => group.headHeight !== undefined),
  ]);

  /** The ends of the lines at each node, from its top left corner. */
  protected readonly anchors = computed(() => {
    const nodes = new Map(this.ends().map((node) => [node.id, node]));
    const anchors = new Map<string, Anchor[]>();
    for (const { id, sourceId, targetId, path } of this.connections()) {
      if (!path) continue;
      for (const [nodeId, type, at] of [
        [sourceId, 'source', path[0]!],
        [targetId, 'target', path[path.length - 1]!],
      ] as const) {
        const node = nodes.get(nodeId);
        if (!node) continue;
        const anchor: Anchor = {
          id: anchorId(id, type, nodeId),
          type,
          x: at.x - node.position.x,
          y: at.y - node.position.y,
        };
        anchors.set(nodeId, [...(anchors.get(nodeId) ?? []), anchor]);
      }
    }
    return anchors;
  });

  protected readonly grid = inject(GridPreference);
  protected readonly viewMode = inject(ViewMode);

  private readonly pointerDragging = signal(false);
  /** Whether a press on the canvas is being dragged: an element, a line or the view. */
  readonly dragging = this.pointerDragging.asReadonly();

  private readonly views = signal(0);
  private readonly currentScale = signal(1);
  /** The zoom as it is drawn; 1 is 100 %. */
  readonly scale = this.currentScale.asReadonly();
  /**
   * Changes whenever the diagram is panned or zoomed, or the canvas or a panel over it gets another
   * size, for what follows these with {@link toView} and {@link placeClear}.
   */
  readonly viewChanges = computed((): number => this.views() + (this.controls?.sizeChanges() ?? 0));

  private readonly canvas = viewChild.required(FCanvasComponent);
  private readonly zoom = viewChild.required(FZoomDirective);
  private readonly flow = viewChild.required(FFlowComponent);
  private readonly flowLines = viewChildren(FConnectionComponent);
  private readonly connection = viewChild.required(FFlowComponent, {
    read: FCreateConnectionSession,
  });
  private readonly mediator = viewChild.required(FFlowComponent, { read: FMediator });

  private readonly view = inject(DocumentView, { optional: true });
  private readonly selection = inject(Selection, { optional: true });
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly controls = inject(CanvasControls, { optional: true });
  private readonly findings = inject(DocumentFindings, { optional: true });
  private readonly store = inject(DocumentStore, { optional: true });
  private readonly shownElements = inject(SHOWN_ELEMENTS, { optional: true });
  private readonly changes = inject(ChangeDetectorRef);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly rendered = signal(false);
  private readonly menuSlot = viewChild.required('menuSlot', { read: ViewContainerRef });
  private readonly loadMenu = inject(CONTEXT_MENU);
  /** Ends what {@link holdOffSystemMenu} has begun for the last menu key. */
  private releaseSystemMenu: (() => void) | undefined;
  private menuPart: Promise<CanvasMenu> | undefined;
  /** What f-flow does not know to be in its group while a pointer is down on a node or group. */
  protected readonly detached = signal<ReadonlySet<string>>(new Set());
  /** Set while a pointer is down on a group, whose focus is then not a choice by keyboard. */
  protected pointerOnGroup = false;
  /** Puts the center of a pressed handle back, see {@link onPointerDown}. */
  private releaseHandle: (() => void) | undefined;
  /** The selection the flow shows, as far as the canvas knows. */
  private selected: readonly string[] = [];
  /** The calls of `select` of f-flow that have not taken effect yet, see {@link queueSelection}. */
  private queued = 0;
  /** Whether the last input on the canvas was a key, not a pointer. */
  private byKeyboard = false;
  /** The last press on the canvas: whether it still holds, and whether it has moved. */
  private press = { x: 0, y: 0, down: false, dragged: false, alt: false };
  /** The nodes and groups under the last press, which a drag takes along. */
  private grabbed:
    | {
        readonly pressed: string;
        readonly ids: readonly string[];
        at: CanvasPoint;
        givenUp?: boolean;
      }
    | undefined;
  /** Whether the press is on a dot or on the handle of a line, and whether that was given up. */
  private lineDrag: 'active' | 'givenUp' | undefined;
  /** Whether the press before that one has moved. */
  private draggedBefore = false;
  /** The element a press has selected, until the press is over. */
  private clicked: string | undefined;
  /** The click whose second half may still come, see {@link uncoverClicked}. */
  private awaited: AwaitedClick | undefined;
  /** Not for the selection the canvas starts with: it keeps the view that was left. */
  private followSelection = false;
  /** The model f-flow has had the time to draw and measure. */
  private drawn = this.store?.model();
  private destroyed = false;

  constructor() {
    if (this.view) this.view.live = () => (this.rendered() ? this.viewport() : undefined);
    // After the render: the frame has read the signal by the time the canvas is made.
    afterNextRender(() => {
      this.controls?.register(this);
      this.controls?.watch(this.element.nativeElement);
    });
    effect(() => {
      const model = this.store?.model();
      if (model !== this.drawn) whenDrawn(() => (this.drawn = model));
    });
    // Shows a selection that was made elsewhere, or that was left here before.
    effect(() => {
      const ids = this.selection?.ids();
      if (ids && this.rendered()) this.show(ids);
    });
    // Before f-flow handles them, which says at once what a key has selected.
    const element = this.element.nativeElement;
    // A held key repeats while a pointer is down, and f-flow reports a click only when it is up.
    const onKey = ({ key, repeat, target }: KeyboardEvent) => {
      if (MODIFIERS.has(key)) return;
      if (!repeat) this.byKeyboard = true;
      if (!this.press.down) this.lineDrag = undefined;
      // A move by key is none of the pointer.
      if (!this.press.down) this.grabbed = undefined;
      if (!isTextEntry(target)) this.applySelection();
    };
    element.addEventListener('keydown', onKey, true);
    element.addEventListener('keydown', (event) => this.keepFromFlow(event), true);
    element.addEventListener(
      'pointerdown',
      ({ clientX, clientY, button, target }) => {
        this.byKeyboard = false;
        // A right press opens the menu; it neither drags nor clicks.
        if (button === 2) return;
        this.draggedBefore = this.press.dragged;
        this.press = { x: clientX, y: clientY, down: true, dragged: false, alt: false };
        this.grabbed = undefined;
        const onLine = (target as Element).closest('.cx-dot, .f-connection-drag-handle');
        this.lineDrag = onLine ? 'active' : undefined;
      },
      true,
    );
    // On the document: the press or the movement may be on the panel over the canvas.
    const onElsewhere = ({ clientX, clientY }: MouseEvent) => {
      const at = this.awaited;
      if (at && Math.hypot(clientX - at.x, clientY - at.y) > CLICK_SLOP) this.stopLettingThrough();
    };
    // A press that has been far from where it began stays a drag, also when it ends there again.
    const onDrag = ({ clientX, clientY }: MouseEvent) => {
      if (!this.press.down) return;
      this.press.dragged ||= this.isDrag(clientX, clientY);
      if (!this.press.dragged) return;
      this.pointerDragging.set(true);
      const grabbed = this.grabbed;
      if (!grabbed || grabbed.givenUp) return;
      grabbed.at = this.toCanvas(clientX, clientY);
      this.draggedOver.emit({ ids: grabbed.ids, at: grabbed.at });
    };
    // Before f-flow and the panels, for which Escape means something else.
    const onEscape = (event: KeyboardEvent) => {
      const grabbed = this.grabbed;
      if (event.key !== 'Escape' || !this.press.down || !this.press.dragged) return;
      if (!grabbed && !this.lineDrag) return;
      event.preventDefault();
      event.stopPropagation();
      if (grabbed?.givenUp || this.lineDrag === 'givenUp') return;
      // f-flow cannot cancel a drag by pointer, only end it; what it then reports is dropped. A line
      // ends where it began, so that no target stays marked.
      let at: CanvasPoint = this.press;
      if (grabbed) {
        grabbed.givenUp = true;
        const { x, y } = this.toView(grabbed.at);
        const view = this.element.nativeElement.getBoundingClientRect();
        at = { x: view.left + x, y: view.top + y };
      } else this.lineDrag = 'givenUp';
      element.ownerDocument.dispatchEvent(
        new MouseEvent('pointerup', { clientX: at.x, clientY: at.y }),
      );
      this.restores.update((n) => n + 1);
    };
    const document = element.ownerDocument;
    document.addEventListener('keydown', onEscape, true);
    document.addEventListener('pointermove', onDrag, true);
    document.addEventListener('pointermove', onElsewhere, true);
    document.addEventListener('pointerdown', onElsewhere, true);
    inject(DestroyRef).onDestroy(() => {
      document.removeEventListener('keydown', onEscape, true);
      document.removeEventListener('pointermove', onDrag, true);
      document.removeEventListener('pointermove', onElsewhere, true);
      document.removeEventListener('pointerdown', onElsewhere, true);
      this.forgetAwaited();
    });
  }

  protected onContextMenu(event: MouseEvent): void {
    const target = event.target as Element;
    if (!this.menu() || !this.store || !this.selection || isTextEntry(target)) return;
    event.preventDefault();
    if (this.connecting() || this.dragging()) return;
    const id = target.closest<HTMLElement>('[data-cx-id]')?.dataset['cxId'];
    if (id === undefined) this.selection.clear();
    else if (!this.selection.ids().includes(id)) this.selection.set([id]);
    this.openMenu(id === undefined ? 'canvas' : 'element', target, {
      x: event.clientX,
      y: event.clientY,
    });
  }

  /**
   * Shift+F10 and the menu key, in the diagram or nowhere in particular. The menu is of the selection,
   * and of the empty canvas without one.
   */
  protected onMenuKey(event: KeyboardEvent): void {
    const { key, shiftKey, ctrlKey, metaKey, altKey, defaultPrevented } = event;
    const asked = key === 'ContextMenu' || (key === 'F10' && shiftKey);
    if (!asked || ctrlKey || metaKey || altKey || defaultPrevented) return;
    const target = event.target as Element;
    const host = this.element.nativeElement;
    const inDiagram = target === host.ownerDocument.body || host.contains(target);
    if (!inDiagram || !this.menu() || !this.store || !this.selection || isTextEntry(target)) return;
    if (host.ownerDocument.querySelector('dialog[open]')) return;
    // Also keeps the browser from asking for its own menu, except for the menu key on Windows.
    event.preventDefault();
    this.releaseSystemMenu?.();
    this.releaseSystemMenu = holdOffSystemMenu(host.ownerDocument, key);
    if (this.connecting() || this.dragging()) return;
    this.applySelection();
    const ids = this.selection.ids();
    const rect = ids.map((id) => this.places().get(id)).find((found) => found !== undefined);
    const view = host.getBoundingClientRect();
    const middle = { x: view.width / 2, y: view.height / 2 };
    const at = rect
      ? this.toView({ x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 })
      : middle;
    const inside = (value: number, size: number) => Math.min(Math.max(value, 0), size);
    this.openMenu(ids.length > 0 ? 'element' : 'canvas', target, {
      x: view.left + inside(at.x, view.width),
      y: view.top + inside(at.y, view.height),
    });
  }

  private openMenu(on: 'element' | 'canvas', target: Element, point: CanvasPoint): void {
    // The release of the press that asked for the menu may go to the menu.
    this.pointerOnGroup = false;
    const host = this.element.nativeElement;
    const flow = host.querySelector<HTMLElement>('f-flow')!;
    const active = host.ownerDocument.activeElement;
    // It has to hold what was pressed: the menu closes for a release anywhere else.
    const keeps = active instanceof HTMLElement && host.contains(active) && active.contains(target);
    const returnFocus = keeps ? active : flow;
    returnFocus.focus({ preventScroll: true });
    this.menuPart ??= loadChunk(this.loadMenu).then(
      (component: Type<CanvasMenu>) => this.menuSlot().createComponent(component).instance,
    );
    void this.menuPart.then(
      (menu) =>
        this.destroyed
          ? undefined
          : menu.open({ canvas: this, actions: this.menu()!, on, point, returnFocus }),
      (error: unknown) => {
        console.error(error);
        // The next time it is tried again.
        this.menuPart = undefined;
        this.store?.setNotice('The menu could not be loaded. Check your connection and try again.');
      },
    );
  }

  /**
   * f-flow takes an arrow with a modifier for more than a kind without lines to draw offers: with
   * Alt for an arrow alone, and with Ctrl or Cmd for a step along a line.
   */
  private keepFromFlow(event: KeyboardEvent): void {
    const { key, altKey, ctrlKey, metaKey, target } = event;
    if (!key.startsWith('Arrow') || isTextEntry(target)) return;
    if (!altKey && (this.connectable() || !(ctrlKey || metaKey))) return;
    // Nor the browser's Back or a scroll step.
    event.preventDefault();
    event.stopPropagation();
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.releaseSystemMenu?.();
    this.controls?.unwatch(this.element.nativeElement);
    this.controls?.unregister(this);
    if (!this.view) return;
    this.view.live = null;
    // A canvas that never drew has nothing worth keeping.
    if (!this.rendered()) return;
    this.view.viewport = this.viewport();
    this.view.left?.();
  }

  /** What the canvas shows now. */
  private viewport(): Viewport {
    const { position, scaledPosition, scale } = this.canvas().transform;
    return {
      position: { x: position.x + scaledPosition.x, y: position.y + scaledPosition.y },
      scale,
    };
  }

  /** Puts everything where the inputs say, after a move that changed nothing. */
  putBack(): void {
    this.restores.update((n) => n + 1);
  }

  /** Whether a line is being drawn, by key or pointer, and waits for its end. */
  connecting(): boolean {
    return this.connection().isActive;
  }

  /**
   * Whether neither of the last two presses was a drag, so that a `dblclick` now is one: the browser
   * also reports it for a click followed by a drag that ends on the element it began on.
   */
  doubleClicked(): boolean {
    return !this.draggedBefore && !this.press.dragged;
  }

  private isDrag(clientX: number, clientY: number): boolean {
    return Math.hypot(clientX - this.press.x, clientY - this.press.y) > CLICK_SLOP;
  }

  zoomIn(): void {
    this.zoom().zoomIn();
  }

  zoomOut(): void {
    this.zoom().zoomOut();
  }

  /** Zooms to this scale, within {@link ZOOM_LIMITS}, around the middle of the view. */
  setScale(scale: number): void {
    const next = Math.min(Math.max(scale, ZOOM_LIMITS.min), ZOOM_LIMITS.max);
    const { width, height } = this.element.nativeElement.getBoundingClientRect();
    const middle = this.viewMiddle();
    this.canvas().transform.scale = next;
    this.moveTo({ x: width / 2 - middle.x * next, y: height / 2 - middle.y * next }, false);
    // At once, not with the debounced event of f-flow: the next step starts from here.
    this.currentScale.set(next);
  }

  /** Shows the whole diagram, at most at 100 %. Without nodes it goes back to the start view. */
  fit(animated = true): void {
    const move = animated && !prefersReducedMotion();
    if (this.isEmpty()) {
      this.reset(move);
      return;
    }
    const area = this.element.nativeElement.getBoundingClientRect();
    const size = this.diagramSize();
    const panels = this.panelsInTheWay(area);
    if (!inTheWay(area, panels)) {
      this.canvas().fitToScreen(fitPadding(area, size), move, true, 1);
      return;
    }
    const { scale, position } = fitAround(area, { ...this.diagramOrigin(), ...size }, panels);
    this.canvas().transform.scale = scale;
    this.moveTo(position, move);
  }

  /** By id, where the elements of the document are drawn; what the view hides is not among them. */
  places(): ReadonlyMap<string, Rect> {
    if (this.shownElements) return this.shownElements();
    return this.store?.kind.layout(this.store.model()).elements ?? new Map();
  }

  /**
   * Shows all selected elements beside the panels, at most at 100 %. Does nothing without a
   * selection of elements the layout knows, or while the canvas is not laid out.
   */
  fitSelection(animated = true): void {
    const ids = this.selection?.ids() ?? [];
    if (!this.store || ids.length === 0) return;
    const elements = this.places();
    const rects = ids.flatMap((id) => elements.get(id) ?? []);
    const area = this.element.nativeElement.getBoundingClientRect();
    if (rects.length === 0 || area.width === 0 || area.height === 0) return;
    const panels = this.panelsAt(area, this.controls?.covered() ?? []);
    const { scale, position } = fitAround(area, unionRects(rects), panels);
    this.canvas().transform.scale = scale;
    this.moveTo(position, animated && !prefersReducedMotion());
  }

  /** Whether the diagram has been shown, so that {@link showing} comes no more. */
  shown(): boolean {
    return this.rendered();
  }

  /** Whether Fit shows the diagram smaller because of this panel. */
  shrinks(panel: Element): boolean {
    if (this.isEmpty()) return false;
    const area = this.element.nativeElement.getBoundingClientRect();
    const diagram = { ...this.diagramOrigin(), ...this.diagramSize() };
    const scale = (except?: Element) =>
      fitAround(area, diagram, this.panelsInTheWay(area, except)).scale;
    return scale() < scale(panel) - 1e-6;
  }

  /**
   * Whether a part of an element, given in canvas coordinates, is outside the view or under a panel.
   * False while the canvas is not laid out.
   */
  isHidden(rect: Rect): boolean {
    const view = this.element.nativeElement.getBoundingClientRect();
    if (view.width === 0 || view.height === 0) return false;
    const from = this.toView(rect);
    const to = this.toView({ x: rect.x + rect.width, y: rect.y + rect.height });
    return (
      from.x < 0 ||
      from.y < 0 ||
      to.x > view.width ||
      to.y > view.height ||
      this.panelsAt(view, this.controls?.covered() ?? []).some((p) => overlaps(p, from, to))
    );
  }

  /**
   * The center and top, from the top left corner of the canvas, nearest to `at` where a label of
   * this size lies under no panel and under none of the `taken` places.
   */
  placeClear(
    size: { readonly width: number; readonly height: number },
    at: CanvasPoint,
    taken: readonly Rect[] = [],
  ): CanvasPoint {
    const view = this.element.nativeElement.getBoundingClientRect();
    const panels = this.panelsAt(view, this.controls?.covered() ?? []);
    return nearestFree(view, [...panels, ...taken], size, at);
  }

  /** The panels Fit keeps clear of, relative to the canvas. */
  private panelsInTheWay(area: DOMRect, except?: Element): Rect[] {
    return this.panelsAt(area, this.controls?.keptClear(except) ?? []);
  }

  /** Panels in the coordinates of the window, relative to the canvas. */
  private panelsAt(area: DOMRect, panels: readonly DOMRect[]): Rect[] {
    return panels.map((panel) => ({
      x: panel.left - area.left,
      y: panel.top - area.top,
      width: panel.width,
      height: panel.height,
    }));
  }

  /** The top left corner of the nodes and groups. */
  private diagramOrigin(): { x: number; y: number } {
    const positions = [...this.nodes(), ...this.groups()].map(({ position }) => position);
    return {
      x: Math.min(...positions.map(({ x }) => x)),
      y: Math.min(...positions.map(({ y }) => y)),
    };
  }

  /** The point of the diagram under a point of the window. */
  toCanvas(clientX: number, clientY: number): CanvasPoint {
    const canvas = this.canvas();
    const view = this.element.nativeElement.getBoundingClientRect();
    const { position, scaledPosition } = canvas.transform;
    const scale = canvas.getScale();
    return {
      x: (clientX - view.left - position.x - scaledPosition.x) / scale,
      y: (clientY - view.top - position.y - scaledPosition.y) / scale,
    };
  }

  /** The point of the diagram in the middle of the canvas. */
  viewMiddle(): CanvasPoint {
    const { left, top, width, height } = this.element.nativeElement.getBoundingClientRect();
    return this.toCanvas(left + width / 2, top + height / 2);
  }

  /** The place of a point of the diagram, from the top left corner of the canvas. */
  toView({ x, y }: CanvasPoint): CanvasPoint {
    const canvas = this.canvas();
    const { position, scaledPosition } = canvas.transform;
    const scale = canvas.getScale();
    return {
      x: position.x + scaledPosition.x + x * scale,
      y: position.y + scaledPosition.y + y * scale,
    };
  }

  protected onViewChange(): void {
    this.currentScale.set(this.canvas().getScale());
    this.views.update((n) => n + 1);
  }

  /**
   * Reveals the element with this id, by its rectangle in the layout of the document. It waits for
   * what the selection opens, e.g. the inspector, and does nothing if it is selected no more.
   * Without animation when the model has just changed, see {@link revealWhenDrawn}. A view that is
   * zoomed out further than `minScale` is zoomed in to it.
   */
  revealElement(id: string, minScale = 0): void {
    const animated = this.store?.model() === this.drawn;
    whenDrawn(() => {
      if (this.destroyed || !this.store) return;
      if (this.selection && !this.selection.ids().includes(id)) return;
      const rect = this.places().get(id);
      if (rect) this.reveal(rect, animated, false, minScale);
    });
  }

  /**
   * Centers an element, given in canvas coordinates, in the free area of the view, unless all of it
   * is in view already. What a panel floating over the canvas hides is not in view. Of an element
   * larger than the free area it shows the top left corner, where the name is, unless `shrink` is
   * set, which zooms out until a free area holds it. A view zoomed out further than `minScale` is
   * zoomed in to it first.
   */
  reveal(rect: Rect, animated = true, shrink = false, minScale = 0): void {
    const canvas = this.canvas();
    const view = this.element.nativeElement.getBoundingClientRect();
    // Not laid out: there is nothing to judge by.
    if (view.width === 0 || view.height === 0) return;
    const covered = this.controls?.covered() ?? [];
    const { position, scaledPosition } = canvas.transform;
    let scale = canvas.getScale();
    const panels = this.panelsAt(view, covered);
    const factor = shrink
      ? shrinkToFree(view, panels, { width: rect.width * scale, height: rect.height * scale })
      : Math.max(1, minScale / scale);
    if (factor !== 1) {
      scale *= factor;
      canvas.transform.scale = scale;
    }
    const width = rect.width * scale;
    const height = rect.height * scale;
    const left = position.x + scaledPosition.x + rect.x * scale;
    const top = position.y + scaledPosition.y + rect.y * scale;
    const hidden = covered.some(
      (panel) =>
        view.left + left < panel.right &&
        view.left + left + width > panel.left &&
        view.top + top < panel.bottom &&
        view.top + top + height > panel.top,
    );
    // A new zoom is drawn only by moving.
    if (
      factor === 1 &&
      !hidden &&
      left >= 0 &&
      top >= 0 &&
      left + width <= view.width &&
      top + height <= view.height
    ) {
      return;
    }
    const free = freeArea(view, panels, { width, height });
    this.moveTo(
      {
        x: free.x + Math.max((free.width - width) / 2, 0) - rect.x * scale,
        y: free.y + Math.max((free.height - height) / 2, 0) - rect.y * scale,
      },
      animated && !prefersReducedMotion(),
    );
  }

  protected severityOf(id: string): string | null {
    return this.findings?.marks().get(id)?.severity ?? null;
  }

  /** The name of an element for screen readers, with what was found about it. */
  protected labelOf({ id, label }: { readonly id: string; readonly label?: string }) {
    const found = this.findings?.marks().get(id)?.summary;
    return found ? [label, found].filter(Boolean).join(', ') : label;
  }

  /** Fits once nodes that were just added have been drawn and measured. */
  fitWhenDrawn(): void {
    whenDrawn(() => {
      if (this.destroyed) return;
      this.fit(false);
    });
  }

  /**
   * Reveals an element that was just added, once it is drawn. Without animation: f-flow leaves the
   * lines behind when the view moves while it measures a new layout.
   */
  revealWhenDrawn(rect: Rect, shrink = false): void {
    whenDrawn(() => {
      if (this.destroyed) return;
      if (shrink) this.reveal(rect, false, true);
      else this.reveal(rect, false);
    });
  }

  /**
   * Runs once the flow has sorted a node that was just added among the others. Sorting moves
   * elements, which takes the focus from a field in one. f-flow says nothing about it: it sorts two
   * frames after the node is drawn, and asks for its first one only after this has.
   */
  afterSorted(then: () => void): void {
    const sorted = () => whenDrawn(() => requestAnimationFrame(then));
    afterNextRender(sorted, { injector: this.injector });
  }

  /** The bounds of the nodes and groups at 100 %. */
  private diagramSize(): { width: number; height: number } {
    const element = this.element.nativeElement;
    const boxes = [...element.querySelectorAll('.f-node, .f-group')].map((node) =>
      node.getBoundingClientRect(),
    );
    const span = (from: number[], to: number[]) =>
      (Math.max(...to) - Math.min(...from)) / this.canvas().getScale();
    return {
      width: span(
        boxes.map((box) => box.left),
        boxes.map((box) => box.right),
      ),
      height: span(
        boxes.map((box) => box.top),
        boxes.map((box) => box.bottom),
      ),
    };
  }

  private moveTo(position: { x: number; y: number }, animated: boolean): void {
    const canvas = this.canvas();
    canvas.transform.position = position;
    canvas.transform.scaledPosition = { x: 0, y: 0 };
    if (animated) canvas.redrawWithAnimation();
    else canvas.redraw();
    canvas.emitCanvasChangeEvent();
  }

  /** 100 % at the origin. The reset of f-flow does nothing without nodes. */
  private reset(animated: boolean): void {
    this.canvas().resetScale();
    this.moveTo({ x: 0, y: 0 }, animated);
  }

  protected onRendered(): void {
    this.showing.emit();
    const view = this.view;
    // What an earlier run stored may show nothing of the diagram as it is now.
    if (view?.earlier && view.viewport && !this.showsDiagram(view.viewport)) view.viewport = null;
    if (view) view.earlier = false;
    if (view?.viewport) this.restore(view.viewport);
    else if (!this.isEmpty()) this.fit(false);
    this.rendered.set(true);
  }

  protected onSelectionChange(event: FSelectionChangeEvent): void {
    const before = this.selected;
    this.selected = [...event.nodeIds, ...event.groupIds, ...event.connectionIds];
    this.selection?.set(this.selected);
    // A queued selection is from before this one and would undo it, so this one follows it.
    if (this.queued > 0) this.queueSelection();
    const added = this.selected.filter((id) => !before.includes(id));
    if (this.byKeyboard) this.revealOnly(added);
    else if (added.length === 1) {
      this.clicked = added[0];
      this.uncoverClicked();
    }
  }

  /**
   * Once the press is over and what it opens is drawn, shows the clicked element if that covers it.
   * Not after a drag, and not for an element too large to be shown beside the panels.
   *
   * A second click may make a double click of this one, so the view waits for it, and a panel that
   * has opened over the clicked point lets a press there through, until the pointer goes elsewhere.
   */
  private uncoverClicked(): void {
    if (this.clicked === undefined || this.press.down) return;
    const id = this.clicked;
    this.clicked = undefined;
    if (this.press.dragged) return;
    this.forgetAwaited();
    const { x, y } = this.press;
    const awaited: AwaitedClick = { id, x, y, through: [], over: false };
    this.awaited = awaited;
    awaited.timer = setTimeout(() => {
      awaited.over = true;
      this.endDoubleClickTime();
    }, DOUBLE_CLICK_TIME);
    whenDrawn(() => {
      if (this.destroyed || this.awaited !== awaited) return;
      for (const panel of this.controls?.openedAt(x, y) ?? []) {
        panel.style.pointerEvents = 'none';
        awaited.through.push(panel);
      }
    });
  }

  /** Shows the clicked element, once no second click can come and no press holds. */
  private endDoubleClickTime(): void {
    const awaited = this.awaited;
    if (!awaited?.over || this.press.down) return;
    this.forgetAwaited();
    // The second press has become a drag.
    if (this.press.dragged || !this.store || !this.selection?.ids().includes(awaited.id)) return;
    const rect = this.places().get(awaited.id);
    if (rect && this.isCoveredBySelection(rect)) this.reveal(rect);
  }

  private stopLettingThrough(): void {
    for (const panel of this.awaited?.through.splice(0) ?? []) panel.style.pointerEvents = '';
  }

  private forgetAwaited(): void {
    clearTimeout(this.awaited?.timer);
    this.stopLettingThrough();
    this.awaited = undefined;
  }

  private isCoveredBySelection(rect: Rect): boolean {
    const view = this.element.nativeElement.getBoundingClientRect();
    const from = this.toView(rect);
    const to = this.toView({ x: rect.x + rect.width, y: rect.y + rect.height });
    const panels = this.panelsAt(view, this.controls?.coveredBySelection() ?? []);
    if (!panels.some((p) => overlaps(p, from, to))) return false;
    const all = this.panelsAt(view, this.controls?.covered() ?? []);
    const size = { width: to.x - from.x, height: to.y - from.y };
    const free = freeArea(view, all, size);
    return free.width >= size.width && free.height >= size.height;
  }

  /** Follows a selection of one more element; of several, none is the one to look at. */
  private revealOnly(added: readonly string[]): void {
    if (added.length === 1) this.revealElement(added[0]!);
  }

  protected isEmpty(): boolean {
    return this.nodes().length === 0 && this.groups().length === 0;
  }

  /**
   * f-flow keeps the drag of a node or group inside the box of its group, so a press takes out of
   * their groups all nodes and the groups that are dragged, except what lies, however deep, in a
   * group that is dragged along. A drag of a group finds the rest in it, so that moves with it.
   *
   * f-flow reads the parent at `mousedown`, which follows at once: the change is drawn here.
   */
  protected onElementPointerDown(id: string, event: PointerEvent): void {
    if (event.button === 2) return;
    const along = this.selected.includes(id) || event.ctrlKey || event.metaKey || event.shiftKey;
    const moving = new Set(along ? [...this.selected, id] : [id]);
    // Not from the dot, where a line begins.
    if (!(event.target as Element).closest('.cx-dot')) {
      const at = this.toCanvas(event.clientX, event.clientY);
      this.grabbed = { pressed: id, ids: [...moving], at };
    }
    const parents = new Map([...this.groups(), ...this.nodes()].map((e) => [e.id, e.parentId]));
    const carried = (element: string) => {
      for (let at = parents.get(element); at !== undefined; at = parents.get(at)) {
        if (moving.has(at)) return true;
      }
      return false;
    };
    const dragged = this.groups().filter((group) => moving.has(group.id));
    this.detached.set(
      new Set(
        [...this.nodes(), ...dragged]
          .filter(({ id, parentId }) => parentId !== undefined && !carried(id))
          .map((element) => element.id),
      ),
    );
    this.changes.detectChanges();
  }

  /**
   * f-flow drags an end of a line only from within 8 px of the center of its handle, however large
   * the handle is. A press on the handle of a selected line counts anywhere on it: until the press
   * ends, f-flow finds the center where the pointer is. It reads it at `mousedown` or `touchstart`,
   * which follow at once.
   */
  protected onPointerDown(event: PointerEvent): void {
    this.releaseHandle?.();
    for (const line of this.flowLines()) {
      if (!line.isSelected()) continue;
      const handle = [line.fDragHandleStart(), line.fDragHandleEnd()].find(
        (end) => end?.hostElement === event.target,
      );
      if (!handle) continue;
      const center = handle.point;
      const pressed = this.flow().getPositionInFlow({ x: event.clientX, y: event.clientY });
      const lent = { x: pressed.x, y: pressed.y };
      handle.point = lent;
      this.releaseHandle = () => {
        // A line drawn anew in the meantime has set its own.
        if (handle.point === lent) handle.point = center;
        this.releaseHandle = undefined;
      };
      return;
    }
  }

  protected onPointerEnd(event: Event): void {
    this.releaseHandle?.();
    this.pointerDragging.set(false);
    if (this.press.down) {
      const { clientX, clientY, altKey } = event as PointerEvent;
      this.press.down = false;
      this.press.alt = altKey;
      this.press.dragged ||= this.isDrag(clientX, clientY);
      if (this.press.dragged && this.grabbed) {
        // f-flow reports the move right after this.
        if (!this.grabbed.givenUp) this.grabbed.at = this.toCanvas(clientX, clientY);
        this.draggedOver.emit(undefined);
      }
      this.uncoverClicked();
      this.endDoubleClickTime();
    }
    if (this.detached().size > 0) this.detached.set(new Set());
  }

  protected onMove(event: FMoveNodesEvent): void {
    const grabbed = this.press.dragged ? this.grabbed : undefined;
    // A read-only document puts back what was dragged.
    if (grabbed?.givenUp || this.viewMode.readOnly()) {
      this.restores.update((n) => n + 1);
      return;
    }
    if (!grabbed) {
      this.moved.emit(event.nodes);
      return;
    }
    const nodes = this.snapped(event.nodes, grabbed.pressed);
    // f-flow has placed what was dragged; snapping may leave all of it where it was.
    if (!nodes) {
      this.restores.update((n) => n + 1);
      return;
    }
    this.moved.emit(nodes.map((n) => ({ ...n, at: grabbed.at })));
  }

  /**
   * Where a drag ends: with snapping, all moved on by what puts the top left corner of the pressed
   * element on a dot of the grid. `undefined` when nothing moves then; a drag that ends where the
   * pressed element already was is none, also when that is between the dots.
   */
  private snapped(
    moves: readonly CanvasMove[],
    pressed: string,
  ): readonly CanvasMove[] | undefined {
    if (!this.grid.snap() || this.unsnapped() || this.press.alt) return moves;
    const held = moves.find(({ id }) => id === pressed)?.position;
    if (!held) return moves;
    const before = new Map([...this.nodes(), ...this.groups()].map((e) => [e.id, e.position]));
    const stays = (id: string, { x, y }: CanvasPoint) => {
      const from = before.get(id);
      return !!from && Math.round(x) === Math.round(from.x) && Math.round(y) === Math.round(from.y);
    };
    if (stays(pressed, held)) return undefined;
    // The dots are in the middle of the cells of the grid, see the pattern of the background.
    const gap = this.grid.gap();
    const onDot = (value: number) => Math.round((value - gap / 2) / gap) * gap + gap / 2;
    const shift = { x: onDot(held.x) - held.x, y: onDot(held.y) - held.y };
    const snapped = moves.map((move) => ({
      ...move,
      position: { x: move.position.x + shift.x, y: move.position.y + shift.y },
    }));
    return snapped.every(({ id, position }) => stays(id, position)) ? undefined : snapped;
  }

  /** The arrows of f-flow pass groups by, so each is a tab stop, and reaching one selects it. */
  protected onGroupFocus(id: string): void {
    if (this.pointerOnGroup || this.selected.includes(id)) return;
    this.selected = [id];
    this.queueSelection();
    this.selection?.set([id]);
    // The browser cannot scroll to it, see canvas.css.
    this.revealElement(id);
  }

  protected onCreateConnection({ sourceId, targetId }: FCreateConnectionEvent): void {
    if (this.lineDrag === 'givenUp') return;
    const source = this.nodeOf(sourceId);
    const target = this.nodeOf(targetId);
    if (source !== undefined && target !== undefined) {
      this.connectRequested.emit({ sourceId: source, targetId: target });
    }
  }

  /** An end dropped on nothing stays where it was. */
  protected onReassign(event: FReassignConnectionEvent): void {
    if (this.lineDrag === 'givenUp') return;
    const connection = this.connections().find(({ id }) => id === event.connectionId);
    if (!connection) return;
    const source = this.nodeOf(event.nextSourceId) ?? connection.sourceId;
    const target = this.nodeOf(event.nextTargetId) ?? connection.targetId;
    if (source === connection.sourceId && target === connection.targetId) return;
    this.relinked.emit({ id: connection.id, sourceId: source, targetId: target });
  }

  /** The node a connector is of. */
  private nodeOf(connectorId: string | undefined): string | undefined {
    if (connectorId === undefined) return undefined;
    const holds = (id: string) =>
      connectorId === id ||
      connectorId === dotId(id) ||
      this.anchors()
        .get(id)
        ?.some((anchor) => anchor.id === connectorId);
    return this.ends().find(({ id }) => holds(id))?.id;
  }

  protected dotId(id: string): string {
    return dotId(id);
  }

  protected onDelete(event: FDeleteSelectedEvent): void {
    this.deleteRequested.emit([...event.nodeIds, ...event.groupIds, ...event.connectionIds]);
  }

  /** Whether a part of a node or group is in view; true while the canvas is not laid out. */
  private showsDiagram({ position, scale }: Viewport): boolean {
    const { width, height } = this.element.nativeElement.getBoundingClientRect();
    if (width === 0 || height === 0) return true;
    const rects = this.store
      ? [...this.places().values()]
      : [...this.nodes(), ...this.groups()].map(({ position }) => ({
          ...position,
          width: 0,
          height: 0,
        }));
    const area = { x: 0, y: 0, width, height };
    const at = (x: number, y: number) => ({ x: position.x + x * scale, y: position.y + y * scale });
    return rects.some((rect) =>
      overlaps(area, at(rect.x, rect.y), at(rect.x + rect.width, rect.y + rect.height)),
    );
  }

  private restore({ position, scale }: Viewport): void {
    const canvas = this.canvas();
    canvas.transform.position = { ...position };
    canvas.transform.scaledPosition = { x: 0, y: 0 };
    canvas.transform.scale = scale;
    canvas.redraw();
    canvas.emitCanvasChangeEvent();
  }

  /** Shows a selection made elsewhere and, except the one left here before, follows it. */
  private show(ids: readonly string[]): void {
    const added = this.select(ids);
    if (this.followSelection) this.revealOnly(added);
    this.followSelection = true;
  }

  /** Shows the selection in the flow and returns what it did not show yet. */
  private select(ids: readonly string[]): readonly string[] {
    if (ids.length === this.selected.length && ids.every((id, i) => id === this.selected[i]))
      return [];
    const added = ids.filter((id) => !this.selected.includes(id));
    this.selected = ids;
    this.queueSelection();
    return added;
  }

  /** The selected ids of nodes and groups, and those of connections. */
  private flowSelection(): [string[], string[]] {
    const among = (elements: readonly { readonly id: string }[]) =>
      elements.map((element) => element.id).filter((id) => this.selected.includes(id));
    return [among([...this.groups(), ...this.nodes()]), among(this.connections())];
  }

  /**
   * `select` of f-flow takes effect only after a timer of its own, which cannot be cancelled. It
   * waits for the changes of the connections, so what waits for them after it runs after it.
   */
  private queueSelection(): void {
    this.flow().select(...this.flowSelection(), false);
    this.queued++;
    this.mediator()
      .execute<FChannelHub>(new ListenConnectionsChangesRequest())
      .pipe(takeOne())
      .listen(this.destroyRef, () => this.queued--);
  }

  /**
   * A key that comes before a selection has taken effect, as on a busy machine, would act on the
   * selection before: `c` would not start a line, Delete would remove what is no longer selected.
   * That is one that is queued, or one made elsewhere that the effect has not shown yet.
   */
  private applySelection(): void {
    const ids = this.selection?.ids();
    if (ids && this.rendered()) this.show(ids);
    if (this.queued === 0) return;
    this.mediator().execute(new SelectRequest(...this.flowSelection(), false));
  }
}

/** A click that has selected an element, while a second one may follow. */
interface AwaitedClick extends CanvasPoint {
  readonly id: string;
  /** The panels that let a press at the clicked point through. */
  readonly through: HTMLElement[];
  /** Whether the time for the second click has passed. */
  over: boolean;
  timer?: ReturnType<typeof setTimeout>;
}

function overlaps(panel: Rect, from: CanvasPoint, to: CanvasPoint): boolean {
  const { x, y, width, height } = panel;
  return from.x < x + width && to.x > x && from.y < y + height && to.y > y;
}

const dotId = (nodeId: string): string => `${nodeId}~dot`;
/** With the node, as the anchor at a new node is made before that at the old one is gone. */
const anchorId = (connectionId: string, type: Anchor['type'], nodeId: string): string =>
  `${connectionId}~${type}~${nodeId}`;

/** Two frames on, when f-flow has drawn and measured what changed. */
function whenDrawn(then: () => void): void {
  requestAnimationFrame(() => requestAnimationFrame(then));
}

function prefersReducedMotion(): boolean {
  return globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}
