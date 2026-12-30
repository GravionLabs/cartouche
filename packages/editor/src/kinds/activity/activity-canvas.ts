import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DOCUMENT,
  ElementRef,
  inject,
  signal,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';
import {
  ACTIVITY_CARD,
  type ActivityDiagram,
  type ActivityNode,
  CLASS_MARKERS,
  drawActivityFlows,
  flowText,
  layoutActivityDiagram,
  mayHaveActivityName,
} from '@gravionlabs/cartouche-uml';
import type { Rect } from '@gravionlabs/cartouche-format';
import { HxButton } from '@gravionlabs/helix-ui';
import { Canvas } from '../../canvas/canvas';
import { GridPreference } from '../../canvas/grid-preference';
import { ViewMode } from '../../canvas/view-mode';
import type {
  CanvasConnection,
  CanvasDrag,
  CanvasGroup,
  CanvasLink,
  CanvasMove,
  CanvasNode,
  CanvasOpenLine,
  CanvasRelink,
} from '../../canvas/canvas-model';
import {
  CanvasGroupTemplate,
  CanvasLineFieldTemplate,
  CanvasNodeTemplate,
} from '../../canvas/canvas-node-template';
import { DocumentStore } from '../../documents/document-store';
import { Selection } from '../../documents/view-state';
import { accentOf } from '../../canvas/accent';
import { cutFrom, DiagramClipboard } from '../diagram-clipboard';
import { announcer, onDiagramKeys } from '../diagram-keys';
import { LineInsert } from '../line-insert';
import { LineTextInPlace } from '../line-text-in-place';
import { moveSelection } from '../move-selection';
import { lineAhead, nextFrom, toldNext } from '../next-element';
import { NextElementButton } from '../next-element-button';
import { type NextElement, NextElementMenu } from '../next-element-menu';
import { RenameField } from '../rename-field';
import { RenameInPlace } from '../rename-in-place';
import {
  addNewNode,
  addNextNode,
  addNodeAfter,
  addStartNode,
  changeGuard,
  dropElements,
  expectsGuard,
  insertNode,
  type InsertType,
  isEnd,
  markedLane,
  moveFlowEnd,
  type NextType,
  refusal,
  relate,
  removeElements,
  renameNode,
} from './activity-changes';
import { copyText, duplicate, pasteText } from './activity-clipboard';
import { ADD_NEXT, CHOOSE_NEXT, DUPLICATE, EDIT_GUARD, MOVE_SELECTION } from './activity-shortcuts';
import { nodeLabel, nodeName, TYPE_TEXTS } from './activity-texts';

interface ActivityCanvasNode extends CanvasNode {
  readonly source: ActivityNode;
  readonly width: number;
  readonly height: number;
  /** The rows of the name, as the SVG shows them. */
  readonly name: string;
  /** Only for a node with a color of its own. */
  readonly accent: string | undefined;
  /** Where the name of a decision stands, from the top left corner of its diamond. */
  readonly nameBox: Rect;
}

/** A lane, drawn behind the nodes and flows. */
interface ActivityCanvasLane extends CanvasGroup {
  readonly name: string;
  /** The part with the name, from the top left corner of the lane. */
  readonly heading: Rect;
  /** The side of the heading that faces the nodes, which has a line. */
  readonly edge: 'top' | 'right' | 'bottom' | 'left';
}

/** The least width of the field for the name of a decision. */
const NAME_FIELD = 96;

/** What can be added at the end of a flow, the most common one first. */
const NEXT_TYPES: readonly NextType[] = ['action', 'decision', 'fork', 'final'];

/** The canvas of an activity diagram. */
@Component({
  selector: 'cx-activity-canvas',
  imports: [
    Canvas,
    CanvasGroupTemplate,
    CanvasLineFieldTemplate,
    CanvasNodeTemplate,
    HxButton,
    NextElementButton,
    NextElementMenu,
    RenameField,
  ],
  templateUrl: './activity-canvas.html',
  styleUrls: ['../nested-canvas.css', './activity-canvas.css'],
  // The styles reach the elements f-flow draws; every rule starts with `cx-activity-canvas`.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:keydown)': 'onKey($event)',
    '(document:copy)': 'clipboard.onCopy($event)',
    '(document:cut)': 'clipboard.onCut($event)',
    '(document:paste)': 'clipboard.onPaste($event)',
  },
})
export class ActivityCanvas {
  private readonly store = inject<DocumentStore<ActivityDiagram>>(DocumentStore);
  private readonly selection = inject(Selection);
  private readonly canvas = viewChild.required(Canvas);
  protected readonly chooseShortcut = CHOOSE_NEXT;
  private readonly nextMenu = viewChild.required<NextElementMenu<NextType>>(NextElementMenu);
  private readonly grid = inject(GridPreference);
  private readonly viewMode = inject(ViewMode);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  protected readonly card = ACTIVITY_CARD;

  /** The lane that would take what is being dragged, which is marked. */
  protected readonly target = signal<string | undefined>(undefined);

  /** What a screen reader is told; the canvas says itself what is selected and connected. */
  private readonly spoken = announcer();
  protected readonly announcement = this.spoken.announcement;

  protected readonly renaming = new RenameInPlace<ActivityDiagram>({
    store: this.store,
    selection: this.selection,
    canvas: () => this.canvas(),
    announce: (message) => this.announce(message),
    // Starts, ends and bars have no name.
    has: (id) => this.mayRename(id),
    nameOf: (id) => this.nameOf(id),
    areaOf: (id) => this.layout().elements.get(id)!,
    rename: renameNode,
  });

  protected readonly clipboard = new DiagramClipboard({
    document: inject(DOCUMENT),
    element: this.element,
    locked: () => this.store.locked(),
    busy: () => this.canvas().connecting(),
    copy: () => copyText(this.store.model(), this.selection.ids()),
    cut: (copied) => {
      cutFrom(this.store, copied, (model) => removeElements(model, copied.ids));
      this.selection.clear();
    },
    paste: (text) => pasteText(this.store, text, this.canvas().viewMiddle()),
    duplicate: () => {
      this.renaming.forgetAdded();
      return duplicate(this.store, this.selection.ids());
    },
    show: ({ ids, area }) => {
      this.selection.set(ids);
      this.canvas().revealWhenDrawn(area, true);
    },
    announce: (message) => this.announce(message),
  });

  private readonly insertMenu = viewChild.required<NextElementMenu<InsertType>>('insertMenu');

  protected readonly inserting = new LineInsert<ActivityDiagram, InsertType>({
    store: this.store,
    selection: this.selection,
    renaming: this.renaming,
    canvas: () => this.canvas(),
    menu: () => this.insertMenu(),
    lines: () => this.connections(),
    insert: (model, id, what) => insertNode(model, id, what),
  });

  protected readonly menu = {
    entries: (ids: readonly string[]) => this.inserting.entries(ids),
    clipboard: this.clipboard,
    canRename: (id: string) => this.renaming.can(id),
    rename: (id: string) => this.renaming.start(id),
    nameAdded: (id: string) => this.renaming.nameIfNamed(id),
  };

  constructor() {
    onDiagramKeys(
      [ADD_NEXT, CHOOSE_NEXT, MOVE_SELECTION],
      () => this.canvas().connecting(),
      (shortcut, event) => {
        if (shortcut === MOVE_SELECTION) this.moveSelected(event.key);
        else if (shortcut === CHOOSE_NEXT) this.chooseNext();
        else if (this.empty()) this.addStart();
        else {
          this.renaming.addBeside(addNodeAfter, (name, other, source) =>
            toldNext(isEnd(this.store.model(), source))(name, other),
          );
        }
      },
    );
  }

  protected readonly layout = computed(() => layoutActivityDiagram(this.store.model()));
  private readonly drawing = computed(() => drawActivityFlows(this.store.model(), this.layout()));

  protected readonly nodes = computed<readonly ActivityCanvasNode[]>(() => {
    const { elements } = this.layout();
    const names = new Map(this.drawing().names.map((name) => [name.elementId, name.box]));
    return this.store.model().nodes.map((node) => {
      const { x, y, width, height } = elements.get(node.id)!;
      const box = names.get(node.id);
      return {
        source: node,
        id: node.id,
        position: { x, y },
        label: nodeLabel(node),
        width,
        height,
        name: node.name ?? '',
        accent: node.color === undefined ? undefined : accentOf(node.color),
        // A decision without a name gets its field to the right.
        nameBox: box
          ? { x: box.x - x, y: box.y - y, width: box.width, height: box.height }
          : { x: width, y: (height - ACTIVITY_CARD.line) / 2, width: 0, height: 0 },
      };
    });
  });

  /** The bands of the lanes where the SVG has them. */
  protected readonly lanes = computed<readonly ActivityCanvasLane[]>(() =>
    (this.layout().lanes ?? []).map(({ id, name, heading, x, y, width, height }) => ({
      id,
      name,
      position: { x, y },
      size: { width, height },
      label: `Lane ${name.replace(/\s*\n\s*/g, ' ')}`,
      inert: true,
      heading: { ...heading, x: heading.x - x, y: heading.y - y },
      edge:
        heading.width < width
          ? heading.x === x
            ? 'right'
            : 'left'
          : heading.y === y
            ? 'bottom'
            : 'top',
    })),
  );

  protected readonly fieldWidth = (box: Rect): number => Math.max(NAME_FIELD, box.width + 16);

  protected readonly markers = { arrow: CLASS_MARKERS.arrow };

  /** The flows as the SVG draws them: the same lines and guards in the same places. */
  protected readonly connections = computed<readonly CanvasConnection[]>(() => {
    const names = new Map(this.store.model().nodes.map((n) => [n.id, nodeName(n)]));
    const { flows, guards } = this.drawing();
    return flows.map(({ flow, points }) => {
      const { id, from, to } = flow;
      return {
        id,
        sourceId: from,
        targetId: to,
        path: points,
        endMarker: 'arrow',
        label: [
          `Flow from ${names.get(from)} to ${names.get(to)}`,
          flowText(flow).replace(/\s*\n\s*/g, ' '),
        ]
          .filter(Boolean)
          .join(', '),
        texts: guards
          .filter((text) => text.elementId === id)
          .map(({ text, x, y, box }) => ({ key: 'guard', text, position: { x, y }, size: box })),
      };
    });
  });

  /** The guard of a flow, edited where it stands, without its square brackets. */
  protected readonly labeling = new LineTextInPlace<ActivityDiagram>({
    store: this.store,
    selection: this.selection,
    canvas: () => this.canvas(),
    announce: (message) => this.announce(message),
    key: 'guard',
    name: 'Guard',
    shortcut: EDIT_GUARD,
    textOf: (model, id) => {
      const flow = model.flows.find((f) => f.id === id);
      return flow && (flow.guard ?? '');
    },
    lineOf: (id) => this.connections().find((connection) => connection.id === id),
    change: changeGuard,
  });

  protected readonly empty = computed(() => this.store.model().nodes.length === 0);

  /** Alt with an arrow. */
  private moveSelected(key: string): void {
    moveSelection(key, this.grid.gap(), {
      store: this.store,
      ids: this.selection.ids(),
      elements: ({ nodes }) => nodes,
      rects: (diagram) => layoutActivityDiagram(diagram).elements,
      move: dropElements,
      nameOf: nodeName,
      things: 'nodes',
      reveal: (rect) => this.canvas().reveal(rect, false),
      announce: (message) => this.announce(message),
    });
  }

  protected onKey(event: KeyboardEvent): void {
    this.renaming.onKey(event);
    this.labeling.onKey(event);
    this.clipboard.onDuplicate(event, DUPLICATE);
  }

  private nodeOf(id: string): ActivityNode | undefined {
    return this.store.model().nodes.find((n) => n.id === id);
  }

  private mayRename(id: string): boolean {
    const node = this.nodeOf(id);
    return !!node && mayHaveActivityName(node.type);
  }

  private nameOf(id: string): string {
    const node = this.nodeOf(id);
    return node ? nodeName(node) : '';
  }

  private announce(message: string): void {
    this.spoken.announce(message);
  }

  protected onDraggedOver(drag: CanvasDrag | undefined): void {
    this.target.set(
      drag && !this.store.locked() ? markedLane(this.store.model(), drag) : undefined,
    );
  }

  protected onMoved(moves: readonly CanvasMove[]): void {
    let message: string | undefined;
    this.store.apply((model) => {
      const dropped = dropElements(model, moves);
      message = dropped.message;
      return dropped.diagram;
    });
    if (message && !this.store.locked()) this.announce(message);
  }

  protected onDelete(ids: readonly string[]): void {
    this.store.apply((model) => removeElements(model, ids));
    this.selection.clear();
  }

  protected onConnect(link: CanvasLink): void {
    if (this.store.locked()) return;
    // What is being typed in another field is kept first.
    this.element.querySelector<HTMLElement>('textarea.rename')?.blur();
    const ends = `from ${this.nameOf(link.sourceId)} to ${this.nameOf(link.targetId)}`;
    let added: string | undefined;
    this.store.apply((model) => {
      const result = relate(model, link);
      added = result.id;
      return result.diagram;
    });
    if (added === undefined) {
      this.announce(`No flow ${ends}: ${refusal(this.store.model(), link)}`);
      return;
    }
    this.selection.set([added]);
    this.typeGuard(added, `Flow ${ends} added`);
  }

  /** Tells of what was added and opens the field for the guard of the new flow where one belongs. */
  private typeGuard(flowId: string, told: string): void {
    const opens = expectsGuard(this.store.model(), flowId) && this.labeling.typeAdded(flowId);
    this.announce(opens ? `${told}. Type its guard, then press Enter.` : told);
  }

  protected readonly nextNodes: readonly NextElement<NextType>[] = NEXT_TYPES.map((type) => ({
    type,
    label: TYPE_TEXTS[type],
  }));

  /** An end is not offered: nothing may follow it. */
  protected readonly insertNodes = this.nextNodes.filter(
    (node): node is NextElement<InsertType> => node.type !== 'final',
  );

  /** A flow let go on the empty canvas: asks which node to add there. */
  protected onLineLetGo(line: CanvasOpenLine): void {
    if (this.unchangeable()) return;
    const reason = refusal(this.store.model(), line);
    if (reason) {
      this.announce(`No flow from ${this.nameOf(line.sourceId)}: ${reason}`);
      return;
    }
    this.nextMenu().open(line, this.element.querySelector<HTMLElement>('f-flow')!);
  }

  /** The node the "+" adds after: nothing follows an end. */
  protected readonly followed = computed(() => {
    const model = this.store.model();
    return nextFrom(
      this.selection.ids(),
      model.direction,
      (id) => (this.nodeOf(id) && !isEnd(model, id) ? this.nameOf(id) : undefined),
      'node',
    );
  });

  /** The line the menu was opened for by key or with the "+". */
  private keyed: CanvasOpenLine | undefined;

  /** Shift+N and the "+": asks which node comes after the selected one. */
  protected chooseNext(): void {
    const [id, ...more] = this.selection.ids();
    if (id === undefined || more.length > 0 || !this.nodeOf(id) || this.unchangeable()) return;
    const direction = this.store.model().direction ?? 'top-bottom';
    const rect = this.layout().elements.get(id)!;
    this.keyed = lineAhead(this.canvas(), this.element, id, rect, direction);
    this.nextMenu().open(this.keyed, this.element.querySelector<HTMLElement>('f-flow')!);
  }

  protected addNext(line: CanvasOpenLine, type: NextType): void {
    // Also what has changed while the menu was open.
    if (this.unchangeable()) return;
    const { sourceId, at } = line;
    if (line === this.keyed) {
      this.renaming.addFrom(
        sourceId,
        (model) => addNodeAfter(model, sourceId, type),
        toldNext(isEnd(this.store.model(), sourceId)),
      );
      return;
    }
    const gap = this.grid.snap() ? this.grid.gap() : undefined;
    let added: string | undefined;
    this.store.apply((model) => {
      const result = addNextNode(model, { sourceId, type, at, gap });
      added = result.id;
      return result.diagram;
    });
    if (added === undefined) return;
    this.selection.set([added]);
    this.canvas().revealWhenDrawn(this.layout().elements.get(added)!);
    const message = `${this.nameOf(added)} added after ${this.nameOf(sourceId)}`;
    const flow = this.store.model().flows.find((f) => f.to === added)!.id;
    if (!this.mayRename(added)) {
      this.typeGuard(flow, message);
      return;
    }
    this.renaming.nameAdded(added, () => this.typeGuard(flow, `Named ${this.nameOf(added!)}`));
    this.announce(`${message}. Type its name, then press Enter.`);
  }

  private unchangeable(): boolean {
    return this.viewMode.on() || this.store.locked();
  }

  protected onRelinked(change: CanvasRelink): void {
    const model = this.store.model();
    const flow = model.flows.find(({ id }) => id === change.id);
    if (!flow || this.store.locked()) return;
    // Only an end that was moved is refused; a flow of a file may be wrong at the other one.
    const reason = refusal(model, {
      ...(change.sourceId === flow.from ? {} : { sourceId: change.sourceId }),
      ...(change.targetId === flow.to ? {} : { targetId: change.targetId }),
    });
    const ends = `from ${this.nameOf(change.sourceId)} to ${this.nameOf(change.targetId)}`;
    if (reason) {
      this.announce(`No flow ${ends}: ${reason}`);
      return;
    }
    this.store.apply((current) => moveFlowEnd(current, change));
    this.announce(`Flow now ${ends}`);
  }

  protected addStart(): void {
    this.addFirst(addStartNode);
  }

  protected addAction(): void {
    this.addFirst(addNewNode);
  }

  /** Adds an element to the empty diagram, selects, shows and tells it, and takes the focus. */
  private addFirst(
    add: (model: ActivityDiagram) => { diagram: ActivityDiagram; id?: string },
  ): void {
    let added: string | undefined;
    this.store.apply((model) => {
      const result = add(model);
      added = result.id;
      return result.diagram;
    });
    if (added === undefined) return;
    this.selection.set([added]);
    this.canvas().fitWhenDrawn();
    this.announce(`${this.nameOf(added)} added`);
    // The button that had the focus is gone.
    this.element.querySelector<HTMLElement>('f-flow')?.focus();
  }
}
