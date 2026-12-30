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
  inject,
  Injector,
  input,
  OnDestroy,
  output,
  signal,
  viewChild,
  viewChildren,
  ViewContainerRef,
  ViewEncapsulation,
} from '@angular/core';
import {
  EFMarkerType,
  FA11yAnnouncer,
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
  SelectRequest,
  takeOne,
} from '@foblex/flow';
import type { AnnotationLayout, Rect } from '@gravionlabs/cartouche-format';
import { deleteWithAnnotations, moveWithNotes } from '../documents/annotation-commands';
import { DocumentStore } from '../documents/document-store';
import { DocumentFindings } from '../documents/findings';
import { DocumentView, SHOWN_ELEMENTS, Selection, Viewport } from '../documents/view-state';
import { isTextEntry } from '../shortcuts/shortcuts';
import { AnnotationInput } from './annotation-input';
import type { ArrowKey } from './annotation-steps';
import { CANVAS_A11Y, KeyboardGrab } from './canvas-a11y';
import {
  annotationsOf,
  dragParents,
  framedElements,
  movesOf,
  NO_ANNOTATIONS,
} from './canvas-annotations';
import { CanvasControls, ZOOM_LIMITS } from './canvas-controls';
import {
  CanvasConnection,
  CanvasDrag,
  CanvasGroup,
  CanvasLineText,
  CanvasLineTextClick,
  CanvasLineInsert,
  CanvasLink,
  CanvasMarker,
  CanvasMove,
  CanvasNode,
  CanvasOpenLine,
  CanvasPoint,
  CanvasRelink,
} from './canvas-model';
import { CanvasMenuActions, CONTEXT_MENU, LazyCanvasMenu } from './canvas-menu';
import { CoversCanvas } from './covers-canvas';
import { FarZoom } from './far-zoom';
import {
  CanvasGroupTemplate,
  CanvasLineFieldTemplate,
  CanvasNodeTemplate,
} from './canvas-node-template';
import { CORNER, drawnLines, lineAnchors } from './canvas-lines';
import { ROUTED, routedBuilder } from './connection-lines';
import { CanvasView, drawnSize, whenDrawn } from './canvas-view';
import { DOUBLE_CLICK_TIME, Gesture, SelectingClick, SettledClick, WindowPoint } from './gesture';
import { GridPreference } from './grid-preference';
import { LineInsertButton } from './line-insert-button';
import { snapped } from './snapped';
import { holdOffSystemMenu } from './system-menu';
import { ViewMode } from './view-mode';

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
 * The line `insertable` names has a "+" beside its texts, and a press on it is reported.
 *
 * A double click on a text of a line is reported, and `editedText` puts the field of the `cxLineField`
 * template in the place of one.
 *
 * Notes and frames stand where `annotations` says, with the texts of the document; a press inside a
 * frame goes to what is below. They are selected and moved as nodes are, unless the kind places all
 * notes itself. A frame that is moved takes its elements along, which are reported as moved instead.
 *
 * With `menu`, a right click, Shift+F10 or the menu key opens the context menu, on an element,
 * which gets selected unless it is, or on the empty canvas. Text fields keep that of the system.
 *
 * But for deleting notes and frames and moving notes, the canvas changes nothing itself; it says what
 * was moved and what is to be removed. The same with lines: on a `connectable` canvas, one drawn from
 * the dot of a node to another node (or with the key `c`), or an end of a selected one dragged
 * elsewhere, is only reported. Only there do Ctrl or Cmd with an arrow follow a line; an arrow with
 * Alt is never a step of the canvas. A line that is let go where nothing is, is reported too, with the
 * place.
 */
@Component({
  selector: 'cx-canvas',
  imports: [CoversCanvas, FarZoom, FFlowModule, LineInsertButton, NgTemplateOutlet],
  templateUrl: './canvas.html',
  styleUrls: ['./canvas.css', './canvas-lines.css', './canvas-annotations.css'],
  host: {
    '[class.cx-no-grid]': '!grid.shown()',
    '[class.cx-view-mode]': 'viewMode.on()',
  },
  // The styles reach the elements f-flow draws; every rule starts with `cx-canvas`.
  encapsulation: ViewEncapsulation.None,
  providers: [
    ...CANVAS_A11Y,
    { provide: F_CONNECTION_BUILDERS, useValue: { [ROUTED]: routedBuilder(CORNER) } },
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Canvas implements OnDestroy {
  readonly nodes = input<readonly CanvasNode[]>([]);
  readonly connections = input<readonly CanvasConnection[]>([]);
  readonly groups = input<readonly CanvasGroup[]>([]);
  /** Where the layout of the kind puts the notes and frames of the document. */
  readonly annotations = input<AnnotationLayout>();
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
   * The text of a line being edited: `cxLineField` stands in its place, or in the middle of the line.
   */
  readonly editedText = input<CanvasLineText>();
  /** The id of the line with a "+" on it, to insert an element into it. */
  readonly insertable = input<string>();

  /** The "+" of the line was pressed. */
  readonly insertRequested = output<CanvasLineInsert>();
  /**
   * Nodes and groups were dragged or moved with the keyboard, all of one gesture at once. The canvas
   * moves notes itself, in the same undo step.
   */
  readonly moved = output<readonly CanvasMove[]>();
  /** Nodes or groups are being dragged with the pointer; `undefined` once that is over. */
  readonly draggedOver = output<CanvasDrag | undefined>();
  /** A line was drawn from a node to a node. */
  readonly connectRequested = output<CanvasLink>();
  /** A line was drawn from a node and let go on the canvas, over no node and no panel. */
  readonly lineLetGo = output<CanvasOpenLine>();
  /** An end of a connection was dragged to another node. */
  readonly relinked = output<CanvasRelink>();
  /**
   * The delete key was pressed; the ids of the selected elements. The canvas deletes selected notes
   * and frames itself, in the same undo step.
   */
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
    return drawnLines(this.connections(), this.markers(), this.editedText(), this.insertable());
  });

  /** The notes and frames as they are drawn, with their texts from the document. */
  protected readonly annotated = computed(() => {
    // Anew, as the positions, after a drag given up.
    this.restores();
    const [layout, store] = [this.annotations(), this.store];
    const support = store?.kind.annotations;
    if (!layout || !support) return NO_ANNOTATIONS;
    const drawn = [...this.nodes(), ...this.groups(), ...this.connections()];
    return annotationsOf(support, store.model(), layout, drawn, this.shownElements?.());
  });
  private readonly boxes = computed(() => {
    const { frames, notes } = this.annotated();
    return [...this.groups(), ...frames, ...this.nodes(), ...notes];
  });

  /** By id, what a frame takes along; every frame is in it, one that stays without elements. */
  private readonly framed = computed(() => {
    const elements = this.notesAreFree() ? [...this.nodes(), ...this.groups()] : [];
    return framedElements(this.annotated(), elements);
  });
  private readonly noteIds = computed(() => new Set(this.annotated().notes.map(({ id }) => id)));

  /** What lines can end at. */
  private readonly ends = computed(() => [
    ...this.nodes(),
    ...this.groups().filter((group) => group.headHeight !== undefined),
  ]);

  /** The ends of the lines at each node, from its top left corner. */
  protected readonly anchors = computed(() => lineAnchors(this.ends(), this.connections()));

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
  /** Tells a screen reader what f-flow does not tell itself. */
  private readonly announcer = viewChild.required(FFlowComponent, { read: FA11yAnnouncer });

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
  private readonly grab = inject(KeyboardGrab);
  private readonly lazyMenu = new LazyCanvasMenu(inject(CONTEXT_MENU), () => this.menuSlot());
  protected readonly annotationInput = new AnnotationInput({
    element: this.element.nativeElement,
    selection: this.selection,
    controls: this.controls,
    annotations: () => this.annotated(),
    nodes: () => this.nodes(),
    connections: () => this.connections(),
    places: () => this.places(),
    busy: () => this.grab.active || this.connecting(),
    doubleClicked: () => this.doubleClicked(),
  });
  /** Ends what {@link holdOffSystemMenu} has begun for the last menu key. */
  private releaseSystemMenu: (() => void) | undefined;
  /** The parents f-flow is told while a pointer is down on an element, see {@link dragParents}. */
  private readonly dragged = signal<ReadonlyMap<string, string | null>>(new Map());
  /** Set while a pointer is down on a group, whose focus is then not a choice by keyboard. */
  protected pointerOnGroup = false;
  /** Puts the center of a pressed handle back, see {@link onPointerDown}. */
  private releaseHandle: (() => void) | undefined;
  /** The selection the flow shows, as far as the canvas knows. */
  private selected: readonly string[] = [];
  /** The calls of `select` of f-flow that have not taken effect yet, see {@link queueSelection}. */
  private queued = 0;
  /** What the pointer and the keyboard are doing. */
  private readonly gesture = new Gesture();
  /** Where in the diagram the last drag of elements is or has ended. */
  private draggedTo: CanvasPoint = { x: 0, y: 0 };
  /** The panels that let a press at the point of the last click through, see {@link awaitSecond}. */
  private readonly through: HTMLElement[] = [];
  private secondClick: ReturnType<typeof setTimeout> | undefined;
  /** Not for the selection the canvas starts with: it keeps the view that was left. */
  private followSelection = false;
  private destroyed = false;
  /** Decides where the view goes; this canvas moves it there. */
  private readonly framing = new CanvasView({
    area: () => this.element.nativeElement.getBoundingClientRect(),
    panels: () => this.controls,
    transform: () => this.viewport(),
    zoom: (scale) => (this.canvas().transform.scale = scale),
    moveTo: (position, animated) => this.moveTo(position, animated),
    fitToScreen: (padding, animated) => this.canvas().fitToScreen(padding, animated, true, 1),
    resetZoom: () => this.canvas().resetScale(),
    corners: () => this.boxes().map(({ position }) => position),
    diagramSize: () => drawnSize(this.element.nativeElement, this.canvas().getScale()),
    hasDocument: () => !!this.store,
    model: () => this.store?.model(),
    places: () => this.places(),
    selected: () => this.selection?.ids() ?? [],
    stillWanted: (id) =>
      !this.destroyed && !!this.store && (this.selection?.ids().includes(id) ?? true),
    reveal: (rect, animated, shrink, minScale) => this.reveal(rect, animated, shrink, minScale),
  });

  constructor() {
    if (this.view) this.view.live = () => (this.rendered() ? this.viewport() : undefined);
    // After the render: the frame has read the signal by the time the canvas is made.
    afterNextRender(() => {
      this.controls?.register(this);
      this.controls?.watch(this.element.nativeElement);
    });
    effect(() => this.framing.follow(this.store?.model()));
    // Shows a selection that was made elsewhere, or that was left here before.
    effect(() => {
      const ids = this.selection?.ids();
      if (ids && this.rendered()) this.show(ids);
    });
    this.listen();
  }

  /** All listeners of the canvas but those of single elements in the template, until it is destroyed. */
  private listen(): void {
    const element = this.element.nativeElement;
    const document = element.ownerDocument;
    const over = new AbortController();
    const signal = over.signal;
    // Before f-flow and the panels, for which these mean something else.
    const first = { capture: true, signal };
    document.addEventListener('keydown', (event) => this.onEscape(event), first);
    document.addEventListener('pointermove', (event) => this.onDrag(event), first);
    // On the document: the press or the movement may be on the panel over the canvas.
    const onElsewhere = (event: MouseEvent) => {
      if (this.gesture.leavesClick(pointOf(event))) this.stopLettingThrough();
    };
    document.addEventListener('pointermove', onElsewhere, first);
    document.addEventListener('pointerdown', onElsewhere, first);
    // Before f-flow, which says at once what a key has selected.
    element.addEventListener('keydown', (event) => this.onKey(event), first);
    element.addEventListener('pointerdown', (event) => this.onPress(event), first);

    element.addEventListener('pointerdown', (event) => this.onPointerDown(event), { signal });
    element.addEventListener('contextmenu', (event) => this.onContextMenu(event), { signal });
    document.addEventListener('keydown', (event) => this.onMenuKey(event), { signal });
    document.addEventListener('pointerup', (event) => this.onPointerEnd(event), { signal });
    document.addEventListener('pointercancel', (event) => this.onPointerEnd(event), { signal });
    this.destroyRef.onDestroy(() => {
      over.abort();
      clearTimeout(this.secondClick);
      this.stopLettingThrough();
    });
  }

  private onKey(event: KeyboardEvent): void {
    const counts = this.gesture.key(event.key, event.repeat);
    if (counts && !isTextEntry(event.target)) this.applySelection();
    if (this.annotationInput.key(event)) {
      event.preventDefault();
      event.stopPropagation();
    } else this.keepFromFlow(event);
  }

  private onPress(event: PointerEvent): void {
    const onLine = (event.target as Element).closest('.cx-dot, .f-connection-drag-handle');
    this.gesture.press(pointOf(event), event.button, onLine !== null);
  }

  private onDrag(event: PointerEvent): void {
    if (!this.gesture.move(pointOf(event))) return;
    this.pointerDragging.set(true);
    const elements = this.gesture.draggedElements;
    if (!elements || elements.givenUp) return;
    this.draggedTo = this.toCanvas(event.clientX, event.clientY);
    // Only an element is dropped into another one, not a note or frame.
    if (!this.isAnnotation(elements.pressed)) {
      this.draggedOver.emit({ ids: elements.ids, at: this.draggedTo });
    }
  }

  private onEscape(event: KeyboardEvent): void {
    if (event.key !== 'Escape') return;
    const givenUp = this.gesture.escape();
    if (!givenUp) return;
    event.preventDefault();
    event.stopPropagation();
    if (givenUp === 'nothing') return;
    // f-flow cannot cancel a drag by pointer, only end it; what it then reports is dropped. A line
    // ends where it began, so that no target stays marked.
    let at = this.gesture.pressedAt;
    const element = this.element.nativeElement;
    if (givenUp === 'elements') {
      const { x, y } = this.toView(this.draggedTo);
      const view = element.getBoundingClientRect();
      at = { x: view.left + x, y: view.top + y };
    }
    element.ownerDocument.dispatchEvent(
      new MouseEvent('pointerup', { clientX: at.x, clientY: at.y }),
    );
    this.restores.update((n) => n + 1);
  }

  private onContextMenu(event: MouseEvent): void {
    const target = event.target as Element;
    if (!this.menu() || !this.store || !this.selection || isTextEntry(target)) return;
    event.preventDefault();
    if (this.connecting() || this.dragging()) return;
    const element = target.closest<HTMLElement>('[data-cx-id]');
    const id = element?.dataset['cxId'];
    if (id === undefined) this.selection.clear();
    else if (!this.selection.ids().includes(id)) this.selection.set([id]);
    this.openMenu(
      id === undefined ? 'canvas' : 'element',
      target,
      { x: event.clientX, y: event.clientY },
      element?.matches('.f-group:not(.cx-frame)'),
    );
  }

  /**
   * Shift+F10 and the menu key, in the diagram or nowhere in particular. The menu is of the selection,
   * and of the empty canvas without one.
   */
  private onMenuKey(event: KeyboardEvent): void {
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

  private openMenu(
    on: 'element' | 'canvas',
    target: Element,
    point: CanvasPoint,
    inGroup = false,
  ): void {
    // The release of the press that asked for the menu may go to the menu.
    this.pointerOnGroup = false;
    const host = this.element.nativeElement;
    const flow = host.querySelector<HTMLElement>('f-flow')!;
    const active = host.ownerDocument.activeElement;
    // It has to hold what was pressed: the menu closes for a release anywhere else.
    const keeps = active instanceof HTMLElement && host.contains(active) && active.contains(target);
    const returnFocus = keeps ? active : flow;
    returnFocus.focus({ preventScroll: true });
    this.lazyMenu.open(
      () =>
        this.destroyed
          ? undefined
          : { canvas: this, actions: this.menu()!, on, inGroup, point, returnFocus },
      () =>
        this.store?.setNotice('The menu could not be loaded. Check your connection and try again.'),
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

  /** Selects the nearest note or frame that way, if there is one, and says whether it did. */
  stepToAnnotation(key: ArrowKey): boolean {
    return this.annotationInput.stepToAnnotation(key);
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
    return this.gesture.doubleClicked;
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
    this.framing.fit(animated);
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
    this.framing.fitSelection(animated);
  }

  /** Whether the diagram has been shown, so that {@link showing} comes no more. */
  shown(): boolean {
    return this.rendered();
  }

  /** Whether Fit shows the diagram smaller because of this panel. */
  shrinks(panel: Element): boolean {
    return this.framing.shrinks(panel);
  }

  /**
   * Whether a part of an element, given in canvas coordinates, is outside the view or under a panel.
   * False while the canvas is not laid out.
   */
  isHidden(rect: Rect): boolean {
    return this.framing.isHidden(rect);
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
    return this.framing.placeClear(size, at, taken);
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
    this.framing.revealElement(id, minScale);
  }

  /**
   * Centers an element, given in canvas coordinates, in the free area of the view, unless all of it
   * is in view already. What a panel floating over the canvas hides is not in view. Of an element
   * larger than the free area it shows the top left corner, where the name is, unless `shrink` is
   * set, which zooms out until a free area holds it. A view zoomed out further than `minScale` is
   * zoomed in to it first.
   */
  reveal(rect: Rect, animated = true, shrink = false, minScale = 0): void {
    this.framing.reveal(rect, animated, shrink, minScale);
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

  private moveTo(position: { x: number; y: number }, animated: boolean): void {
    const canvas = this.canvas();
    canvas.transform.position = position;
    canvas.transform.scaledPosition = { x: 0, y: 0 };
    if (animated) canvas.redrawWithAnimation();
    else canvas.redraw();
    canvas.emitCanvasChangeEvent();
  }

  protected onRendered(): void {
    this.showing.emit();
    const view = this.view;
    // What an earlier run stored may show nothing of the diagram as it is now.
    if (view?.earlier && view.viewport && !this.framing.showsDiagram(view.viewport))
      view.viewport = null;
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
    if (this.gesture.byKeyboard) this.revealOnly(added);
    else if (added.length === 1) this.awaitSecond(this.gesture.select(added[0]!));
  }

  /**
   * Once what a click opens is drawn, shows the clicked element if that covers it. Not for an element
   * too large to be shown beside the panels.
   *
   * A second click may make a double click of this one, so the view waits for it, and a panel that
   * has opened over the clicked point lets a press there through, until the pointer goes elsewhere.
   */
  private awaitSecond(click: SelectingClick | undefined): void {
    if (!click) return;
    clearTimeout(this.secondClick);
    this.stopLettingThrough();
    this.secondClick = setTimeout(
      () => this.uncoverClicked(this.gesture.timeOver()),
      DOUBLE_CLICK_TIME,
    );
    whenDrawn(() => {
      if (this.destroyed || !this.gesture.awaits(click)) return;
      for (const panel of this.controls?.openedAt(click.at.x, click.at.y) ?? []) {
        panel.style.pointerEvents = 'none';
        this.through.push(panel);
      }
    });
  }

  /** Shows the clicked element, once no second click can come and no press holds. */
  private uncoverClicked(click: SettledClick | undefined): void {
    if (!click) return;
    this.stopLettingThrough();
    if (click.dragged || !this.store || !this.selection?.ids().includes(click.id)) return;
    const rect = this.places().get(click.id);
    if (rect && this.framing.isCoveredBySelection(rect)) this.reveal(rect);
  }

  private stopLettingThrough(): void {
    for (const panel of this.through.splice(0)) panel.style.pointerEvents = '';
  }

  /** Follows a selection of one more element; of several, none is the one to look at. */
  private revealOnly(added: readonly string[]): void {
    if (added.length === 1) this.revealElement(added[0]!);
  }

  protected isEmpty(): boolean {
    return this.boxes().length === 0;
  }

  /**
   * A press gives the nodes and groups the parents that a drag needs, see {@link dragParents}.
   *
   * f-flow reads the parent at `mousedown`, which follows at once: the change is drawn here.
   */
  protected onElementPointerDown(id: string, event: PointerEvent): void {
    if (event.button === 2 || this.isFixed(id)) return;
    const along = this.selected.includes(id) || event.ctrlKey || event.metaKey || event.shiftKey;
    const moving = new Set(along ? [...this.selected, id] : [id]);
    const framed = this.framed();
    const parents = dragParents(moving, this.nodes(), this.groups(), framed);
    const ids = new Set([...moving].flatMap((moved) => framed.get(moved) ?? [moved]));
    this.gesture.grab(
      id,
      [...ids].filter((moved) => !this.noteIds().has(moved)),
    );
    this.dragged.set(parents);
    this.changes.detectChanges();
  }

  /**
   * f-flow drags an end of a line only from within 8 px of the center of its handle, however large
   * the handle is. A press on the handle of a selected line counts anywhere on it: until the press
   * ends, f-flow finds the center where the pointer is. It reads it at `mousedown` or `touchstart`,
   * which follow at once.
   */
  private onPointerDown(event: PointerEvent): void {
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

  private onPointerEnd(event: PointerEvent): void {
    this.releaseHandle?.();
    this.pointerDragging.set(false);
    const release = this.gesture.release(pointOf(event), event.altKey);
    if (release) {
      const elements = this.gesture.draggedElements;
      if (elements) {
        // f-flow reports the move right after this.
        if (!elements.givenUp) this.draggedTo = this.toCanvas(event.clientX, event.clientY);
        this.draggedOver.emit(undefined);
      }
      this.awaitSecond(release.click);
      this.uncoverClicked(release.settled);
    }
    if (this.dragged().size > 0) this.dragged.set(new Map());
  }

  protected onMove(event: FMoveNodesEvent): void {
    const grabbed = this.gesture.draggedElements;
    // A read-only document puts back what was dragged.
    if (grabbed?.givenUp || this.viewMode.readOnly()) {
      this.restores.update((n) => n + 1);
      return;
    }
    const moves = movesOf(event.nodes, this.framed(), this.drawnAt());
    if (!grabbed) {
      this.move(moves);
      return;
    }
    // A frame has a margin around its elements, so one of these goes on the grid.
    const held = this.framed().get(grabbed.pressed)?.[0] ?? grabbed.pressed;
    const snaps = this.grid.snap() && !this.unsnapped() && !grabbed.alt;
    const nodes = snaps ? snapped(moves, held, this.boxes(), this.grid.gap()) : moves;
    // f-flow has placed what was dragged; snapping may leave all of it where it was.
    if (!nodes) {
      this.restores.update((n) => n + 1);
      return;
    }
    // The pointer is on the note or the border of the frame, which says nothing of the elements.
    if (this.isAnnotation(grabbed.pressed)) this.move(nodes);
    else this.move(nodes.map((n) => ({ ...n, at: this.draggedTo })));
  }

  /**
   * Stores the places of the notes and reports the other moves, in one undo step. Notes and frames go
   * back to where the document has them if that changes nothing.
   */
  private move(moves: readonly CanvasMove[]): void {
    const { store } = this;
    const before = store?.model();
    const elements = moves.filter(({ id }) => !this.noteIds().has(id));
    const report = () => {
      if (elements.length > 0) this.moved.emit(elements);
    };
    const drawn = this.drawnAt();
    // One that was only picked up and put down gets no position.
    const notes = moves.filter(({ id, position }) => {
      const from = this.noteIds().has(id) && drawn.get(id);
      return (
        from &&
        (Math.round(position.x) !== Math.round(from.x) ||
          Math.round(position.y) !== Math.round(from.y))
      );
    });
    if (store && notes.length > 0 && this.notesAreFree()) moveWithNotes(store, notes, report);
    else report();
    if (store?.model() === before && this.annotated() !== NO_ANNOTATIONS) this.putBack();
  }

  /**
   * Moves all that is selected by one step of the grid, when a note or frame is among it and can be
   * moved. Returns false when none is, and the kind moves its elements itself.
   */
  moveAnnotated(key: ArrowKey): boolean {
    const { store } = this;
    const ids = this.selection?.ids() ?? [];
    if (!store || !this.notesAreFree() || !ids.some((id) => this.isAnnotation(id))) return false;
    if (this.viewMode.readOnly() || this.grab.active) return true;
    const direction = key.slice('Arrow'.length).toLowerCase();
    const step = this.grid.gap() * (direction === 'left' || direction === 'up' ? -1 : 1);
    const across = direction === 'left' || direction === 'right';
    const drawn = this.drawnAt();
    const moves = ids.flatMap((id): CanvasMove[] => {
      const at = drawn.get(id);
      if (!at || this.isFixed(id)) return [];
      return [{ id, position: { x: at.x + (across ? step : 0), y: at.y + (across ? 0 : step) } }];
    });
    const before = store.model();
    this.move(movesOf(moves, this.framed(), drawn));
    if (store.model() === before) return true;
    const places = this.places();
    const rects = moves.flatMap(({ id }) => places.get(id) ?? []);
    if (rects.length > 0) this.reveal(around(rects), false);
    const [first, ...more] = moves;
    const box = this.boxes().find(({ id }) => id === first!.id);
    const what = more.length > 0 ? `${moves.length} elements` : (box?.label ?? first!.id);
    this.announcer().announce(`${what} moved ${direction}`);
    return true;
  }

  /** By id, where the nodes, groups, notes and frames are drawn. */
  private drawnAt(): ReadonlyMap<string, CanvasPoint> {
    return new Map(this.boxes().map(({ id, position }) => [id, position]));
  }

  /** Whether notes, and elements with their frames, have positions of their own in this kind. */
  private notesAreFree(): boolean {
    const support = this.store?.kind.annotations;
    return !!support && !support.linkedNotesOnly;
  }

  private isAnnotation(id: string): boolean {
    return this.noteIds().has(id) || this.framed().has(id);
  }

  /** Whether the id is that of a note or frame that cannot be moved. */
  protected isFixed(id: string): boolean {
    if (this.noteIds().has(id)) return !this.notesAreFree();
    return this.framed().get(id)?.length === 0;
  }

  /** The parent f-flow is told, which during a press may be another than that of the kind. */
  protected parentOf({ id, parentId }: CanvasNode | CanvasGroup): string | null | undefined {
    const during = this.dragged().get(id);
    return during === undefined ? parentId : during;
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

  protected onCreateConnection(event: FCreateConnectionEvent): void {
    if (this.gesture.lineGivenUp) return;
    const source = this.nodeOf(event.sourceId);
    if (source === undefined) return;
    const target = this.nodeOf(event.targetId);
    if (target !== undefined) {
      this.connectRequested.emit({ sourceId: source, targetId: target });
      return;
    }
    // f-flow gives the place in the window.
    const { x, y } = event.dropPosition;
    if (!this.gesture.lineLetGo || !this.isFreeAt(x, y)) return;
    this.lineLetGo.emit({ sourceId: source, at: this.toCanvas(x, y), point: { x, y } });
  }

  /** Whether the canvas itself is at this point of the window: no node and no panel over it. */
  private isFreeAt(x: number, y: number): boolean {
    const element = this.element.nativeElement;
    const hit = element.ownerDocument.elementFromPoint(x, y);
    return !!hit && element.contains(hit) && !hit.closest('.f-node, .cx-minimap');
  }

  /** An end dropped on nothing stays where it was. */
  protected onReassign(event: FReassignConnectionEvent): void {
    if (this.gesture.lineGivenUp) return;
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
    const ids = [...event.nodeIds, ...event.groupIds, ...event.connectionIds];
    const { store, selection, viewMode } = this;
    if (!store || !selection) this.deleteRequested.emit(ids);
    else {
      deleteWithAnnotations({ store, selection, viewMode }, ids, (elements) =>
        this.deleteRequested.emit(elements),
      );
    }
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
    return [among(this.boxes()), among(this.connections())];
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

const pointOf = ({ clientX, clientY }: MouseEvent): WindowPoint => ({ x: clientX, y: clientY });

/** The smallest rectangle around all. */
function around(rects: readonly Rect[]): Rect {
  const x = Math.min(...rects.map((rect) => rect.x));
  const y = Math.min(...rects.map((rect) => rect.y));
  const right = Math.max(...rects.map((rect) => rect.x + rect.width));
  const bottom = Math.max(...rects.map((rect) => rect.y + rect.height));
  return { x, y, width: right - x, height: bottom - y };
}

const dotId = (nodeId: string): string => `${nodeId}~dot`;
