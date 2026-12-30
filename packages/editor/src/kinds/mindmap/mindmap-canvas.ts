import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  DOCUMENT,
  effect,
  ElementRef,
  inject,
  signal,
  untracked,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';
import type { Point, Rect } from '@gravionlabs/cartouche-format';
import {
  branchColors,
  type DropPlace,
  dropPlaceOf,
  type MindMap,
  moveNode,
  NODE_CARD,
  nodeLines,
} from '@gravionlabs/cartouche-mindmap';
import { Canvas } from '../../canvas/canvas';
import type {
  CanvasConnection,
  CanvasDrag,
  CanvasMove,
  CanvasNode,
} from '../../canvas/canvas-model';
import { CanvasNodeTemplate } from '../../canvas/canvas-node-template';
import { ViewMode } from '../../canvas/view-mode';
import { DocumentStore } from '../../documents/document-store';
import { FoldedBranches, Selection } from '../../documents/view-state';
import { accentOf } from '../../canvas/accent';
import { cutFrom, DiagramClipboard } from '../diagram-clipboard';
import { RenameField } from '../rename-field';
import { RenameInPlace } from '../rename-in-place';
import { mayRun, OPEN_MODAL, type Shortcut, shortcutOf } from '../../shortcuts/shortcuts';
import {
  addTopicBelow,
  addTopicBeside,
  type Direction,
  draggedTopic,
  findTopic,
  idsBelow,
  type Move,
  moveOf,
  parentOf,
  removeTopics,
  renameTopic,
  shiftTopic,
  stepFrom,
} from './mindmap-changes';
import { copyText, duplicate, pasteText } from './mindmap-clipboard';
import { MindMapSpeech } from './mindmap-speech';
import { MindMapView } from './mindmap-view';
import { ADD_CHILD, ADD_SIBLING, DUPLICATE, FOLD, MOVE, STEP } from './mindmap-shortcuts';

interface TopicNode extends CanvasNode {
  /** The text as stored, which a field edits. */
  readonly text: string;
  /** The lines the card shows, as the SVG breaks them. */
  readonly shown: string;
  readonly root: boolean;
  readonly width: number;
  readonly height: number;
  readonly accent: string;
  /** The side its branches go to, where the button that folds them is; none without children. */
  readonly fold: 'left' | 'right' | undefined;
  /** How many nodes it hides; 0 while it is not folded. */
  readonly hidden: number;
}

/** A line of the SVG, without the points it gives twice where it does not turn. */
const pathOf = (route: readonly Point[]): readonly Point[] =>
  route.filter((point, i) => i === 0 || point.x !== route[i - 1]!.x || point.y !== route[i - 1]!.y);

const MOVE_WORDS: Readonly<Record<Move, string>> = {
  up: 'up',
  down: 'down',
  out: 'a level out',
  in: 'a level in',
};

/**
 * The canvas of a mind map: the nodes where the layout puts them. Dragging one, or Alt with an
 * arrow, moves it with its branch to another parent or place. Branches are folded in the view only.
 */
@Component({
  selector: 'cx-mindmap-canvas',
  imports: [Canvas, CanvasNodeTemplate, RenameField],
  templateUrl: './mindmap-canvas.html',
  styleUrl: './mindmap-canvas.css',
  // The styles reach the elements f-flow draws; every rule starts with `cx-mindmap-canvas`.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:keydown)': 'onKey($event)',
    '(document:copy)': 'clipboard.onCopy($event)',
    '(document:cut)': 'clipboard.onCut($event)',
    '(document:paste)': 'clipboard.onPaste($event)',
  },
})
export class MindMapCanvas {
  private readonly store = inject<DocumentStore<MindMap>>(DocumentStore);
  private readonly selection = inject(Selection);
  private readonly viewMode = inject(ViewMode);
  private readonly folded = inject(FoldedBranches);
  private readonly view = inject(MindMapView);
  private readonly document = inject(DOCUMENT);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly canvas = viewChild.required(Canvas);

  protected readonly card = NODE_CARD;

  /** What a screen reader is told. */
  private readonly spoken = inject(MindMapSpeech);
  protected readonly announcement = this.spoken.announcement;

  /** Where the topic that is being dragged would go. */
  private readonly target = signal<DropPlace['mark'] | undefined>(undefined);

  /** The topic the one that was added last was added from. */
  private addedFrom: string | undefined;

  protected readonly renaming = new RenameInPlace<MindMap>({
    store: this.store,
    selection: this.selection,
    canvas: () => this.canvas(),
    announce: (message) => this.spoken.announce(message),
    has: (id) => findTopic(this.store.model(), id) !== undefined,
    nameOf: (id) => this.nameOf(id),
    areaOf: (id) => this.areaOf(id),
    rename: renameTopic,
    drop: (id) => this.dropAdded(id),
  });

  protected readonly clipboard = new DiagramClipboard({
    document: inject(DOCUMENT),
    element: inject<ElementRef<HTMLElement>>(ElementRef).nativeElement,
    locked: () => this.store.locked(),
    busy: () => this.canvas().connecting(),
    copy: () => copyText(this.store.model(), this.selection.ids()),
    cut: (copied) => {
      const before = this.store.model();
      // Only the central topic stays; a copy of it holds all others.
      if (removeTopics(before, copied.ids) === before) {
        return 'Copied only: the central topic cannot be cut';
      }
      cutFrom(this.store, copied, (model) => removeTopics(model, copied.ids));
      this.selection.clear();
      return undefined;
    },
    paste: (text) =>
      pasteText(
        this.store,
        text,
        // An undo leaves the id of a removed node selected.
        this.selection.ids().find((id) => findTopic(this.store.model(), id) !== undefined),
        (ids) => this.placesWith(ids),
        (message) => this.spoken.announce(message),
      ),
    duplicate: () => {
      const { root } = this.store.model();
      const [only, ...more] = this.selection.ids();
      if (only === root.id && more.length === 0) {
        this.spoken.announce('The central topic is not duplicated');
      }
      return duplicate(this.store, this.selection.ids(), (ids) => this.placesWith(ids));
    },
    show: ({ ids, area }) => {
      this.selection.set(ids);
      this.canvas().revealWhenDrawn(area, true);
    },
    announce: (message) => this.spoken.announce(message),
  });

  protected readonly menu = {
    clipboard: this.clipboard,
    canRename: (id: string) => this.renaming.can(id),
    rename: (id: string) => this.renaming.start(id),
  };

  /** The node that has the bar to add to it: the only selected one, while it can be changed. */
  protected readonly barNode = computed(() => {
    const [id, ...more] = this.selection.ids();
    const editable = !this.store.locked() && !this.viewMode.on();
    return more.length === 0 && editable ? id : undefined;
  });

  protected readonly layout = this.view.layout;
  private readonly colors = computed(() => branchColors(this.store.model()));

  protected readonly nodes = computed<readonly TopicNode[]>(() => {
    const { elements } = this.layout();
    const { root } = this.store.model();
    const nodes: TopicNode[] = [];
    const locked = this.store.locked();
    const folded = this.folded.ids();
    const visit = (node: MindMap['root'], parent?: string) => {
      const { x, y, width, height } = elements.get(node.id)!;
      const isRoot = node === root;
      const closed = folded.has(node.id) && node.children.length > 0;
      const hidden = closed ? idsBelow(this.store.model(), node.id).length : 0;
      nodes.push({
        id: node.id,
        position: { x, y },
        label: `${isRoot ? 'Central topic' : 'Topic'} ${node.text}${closed ? `, folded, ${hidden} hidden` : ''}`,
        draggable: !isRoot && !locked,
        // A drag takes what lies below a topic along. Those below the central one are not marked
        // as in it, as it is not dragged.
        ...(parent !== undefined && parent !== root.id ? { parentId: parent } : {}),
        unconnectable: true,
        text: node.text,
        shown: nodeLines(node.text).join('\n'),
        root: isRoot,
        width,
        height,
        accent: accentOf(isRoot ? root.color : this.colors().get(node.id)),
        // The first branches of the central topic go to the right.
        fold:
          node.children.length === 0 ? undefined : isRoot || x + width / 2 > 0 ? 'right' : 'left',
        hidden,
      });
      if (!closed) node.children.forEach((child) => visit(child, node.id));
    };
    visit(root);
    return nodes;
  });

  /** The lines as the SVG draws them; they are part of the tree and are not selected. */
  protected readonly connections = computed<readonly CanvasConnection[]>(() => {
    const { routes } = this.layout();
    const connections: CanvasConnection[] = [];
    const visit = (parent: MindMap['root']) => {
      for (const child of parent.children.filter(({ id }) => routes.has(id))) {
        connections.push({
          // No id of a node: those are words, without `~`.
          id: `line~${child.id}`,
          sourceId: parent.id,
          targetId: child.id,
          path: pathOf(routes.get(child.id)!),
          color: accentOf(this.colors().get(child.id)),
          fixedEnds: true,
          unselectable: true,
          label: `Branch from ${this.nameOf(parent.id)} to ${this.nameOf(child.id)}`,
        });
        visit(child);
      }
    };
    visit(this.store.model().root);
    return connections;
  });

  constructor() {
    // Before the canvas, which takes the arrows and Tab's focus for itself.
    const onKey = (event: KeyboardEvent) => {
      const shortcut = shortcutOf(event, [ADD_SIBLING, ADD_CHILD, STEP, MOVE, FOLD]);
      if (shortcut) this.onTreeKey(shortcut, event);
    };
    this.document.addEventListener('keydown', onKey, true);
    inject(DestroyRef).onDestroy(() => this.document.removeEventListener('keydown', onKey, true));
    // What is selected is shown, e.g. a hit of the search or a problem in a folded branch.
    effect(() => {
      const ids = this.selection.ids();
      this.store.model();
      untracked(() => this.view.show(ids));
    });
    // DOM focus stays on the diagram; this tells which topic a screen reader is at.
    effect(() => {
      const [id, ...more] = this.selection.ids();
      untracked(() =>
        this.canvas().afterSorted(() => this.describeActive(more.length ? undefined : id)),
      );
    });
  }

  protected onKey(event: KeyboardEvent): void {
    this.renaming.onKey(event);
    this.clipboard.onDuplicate(event, DUPLICATE);
  }

  /** Folds the branches of a node away, or shows them again. */
  protected toggle(id: string): void {
    const below = new Set(idsBelow(this.store.model(), id));
    if (below.size === 0) {
      this.spoken.announce(`${this.nameOf(id)} has no topics below`);
      return;
    }
    if (this.folded.ids().has(id)) {
      this.folded.unfold([id]);
      this.spoken.announce(`${this.nameOf(id)} unfolded`);
    } else {
      // A field or a selection in what is hidden goes first.
      const renamed = this.renaming.renaming();
      if (renamed !== undefined && below.has(renamed)) {
        (this.document.activeElement as HTMLElement | null)?.blur();
      }
      const selected = this.selection.ids();
      if (selected.some((one) => below.has(one))) {
        this.selection.set([...new Set(selected.map((one) => (below.has(one) ? id : one)))]);
      }
      this.folded.fold(id);
      this.spoken.announce(`${this.nameOf(id)} folded, ${below.size} hidden`);
    }
    // The bands move, and the node with them.
    this.canvas().revealWhenDrawn(this.areaOf(id));
  }

  /** The class that marks a topic as the place a dragged one would take. */
  protected markOf(id: string): string {
    const mark = this.target();
    return mark?.id === id ? `drop-${mark.at}` : '';
  }

  protected onDraggedOver(drag: CanvasDrag | undefined): void {
    this.target.set(drag && !this.store.locked() ? this.placeOf(drag)?.mark : undefined);
  }

  private placeOf({ ids, at }: CanvasDrag): (DropPlace & { readonly id: string }) | undefined {
    const model = this.store.model();
    const id = draggedTopic(model, ids);
    const place = id === undefined ? undefined : dropPlaceOf(model, this.layout(), id, at);
    return place && { ...place, id: id! };
  }

  /** Stores a drop. What goes nowhere is put back, as is a move without a pointer. */
  protected onMoved(moves: readonly CanvasMove[]): void {
    const at = moves.find((move) => move.at)?.at;
    const drop = at && this.placeOf({ ids: moves.map(({ id }) => id), at });
    const moved =
      drop && this.move(drop.id, (model) => moveNode(model, drop.id, drop.parent, drop.place));
    if (!moved) this.canvas().putBack();
  }

  /** Moves a topic with Alt and an arrow. */
  private shift(id: string, direction: Direction): void {
    const places = this.layout().elements;
    const model = this.store.model();
    if (id === model.root.id) {
      this.spoken.announce('The central topic is not moved');
      return;
    }
    const move = moveOf(model, places, id, direction);
    if (!this.move(id, (before) => shiftTopic(before, places, id, move))) {
      this.spoken.announce(`${this.nameOf(id)} cannot move ${MOVE_WORDS[move]}`);
    }
  }

  /** One undo step; the moved topic stays selected, is shown and told about. */
  private move(id: string, change: (model: MindMap) => MindMap): boolean {
    const before = this.store.model();
    this.store.apply(change);
    const after = this.store.model();
    if (after === before) return false;
    this.view.show([id]);
    this.selection.set([id]);
    this.canvas().revealWhenDrawn(this.areaOf(id));
    const parent = parentOf(after.root, id)!;
    const place = parent.children.findIndex((child) => child.id === id) + 1;
    this.spoken.announce(
      `${this.nameOf(id)} moved to place ${place} of ${parent.children.length} below ${this.nameOf(parent.id)}`,
    );
    return true;
  }

  /** Enter, Tab, the arrows and Alt with an arrow, for the one selected topic. */
  private onTreeKey(shortcut: Shortcut, event: KeyboardEvent): void {
    const target = event.target as Element;
    // Not the keys of a button, a menu or the minimap.
    const inDiagram = this.element.contains(target) && target.matches('f-flow, .f-node');
    // Tab is taken only in the diagram, so that it moves on from anywhere else.
    if (!inDiagram && (target !== this.document.body || shortcut === ADD_CHILD)) return;
    const [id, ...more] = this.selection.ids();
    if (id === undefined || more.length > 0 || !findTopic(this.store.model(), id)) return;
    // View mode hides what adds; a topic moves in it, as elements of other diagrams do.
    const adds = shortcut === ADD_CHILD || shortcut === ADD_SIBLING;
    if (adds && (this.store.locked() || this.viewMode.on())) return;
    if (shortcut === MOVE && this.store.locked()) return;
    if (this.document.querySelector(OPEN_MODAL)) return;
    event.preventDefault();
    event.stopPropagation();
    if (!mayRun(event, shortcut, this.document)) return;
    if (shortcut === FOLD) this.toggle(id);
    else if (shortcut === STEP) this.step(id, event.key as Direction);
    else if (shortcut === MOVE) this.shift(id, event.key as Direction);
    else if (shortcut === ADD_SIBLING && id !== this.store.model().root.id) this.addBeside(id);
    else this.addBelow(id);
  }

  private step(from: string, direction: Direction): void {
    const to = stepFrom(this.store.model(), this.layout().elements, from, direction);
    if (to === undefined) {
      this.canvas().stepToAnnotation(direction);
      return;
    }
    this.selection.set([to]);
    const root = to === this.store.model().root.id;
    this.spoken.announce(`${root ? 'Central topic' : 'Topic'} ${this.nameOf(to)}`);
  }

  private describeActive(id: string | undefined): void {
    const flow = this.element.querySelector('f-flow');
    const node = [...this.element.querySelectorAll('.f-node, .f-group')].find(
      (found) => found.getAttribute('data-cx-id') === id,
    );
    if (node?.id) flow?.setAttribute('aria-activedescendant', node.id);
    else flow?.removeAttribute('aria-activedescendant');
  }

  protected addBelow(id: string): void {
    this.add(id, (model) => addTopicBelow(model, id), `below ${this.nameOf(id)}`);
  }

  protected addBeside(id: string): void {
    this.add(id, (model) => addTopicBeside(model, id), `beside ${this.nameOf(id)}`);
  }

  /** Adds a node, selects it, shows it and opens the field of its name. */
  private add(
    from: string,
    change: (model: MindMap) => { diagram: MindMap; id?: string },
    where: string,
  ): void {
    let added: string | undefined;
    let tried = false;
    this.store.apply((model) => {
      const result = change(model);
      tried = true;
      added = result.id;
      return result.diagram;
    });
    if (added === undefined) {
      if (tried) this.spoken.announce('No topic added: this branch is as deep as a file can hold');
      return;
    }
    this.addedFrom = from;
    this.view.show([added]);
    this.selection.set([added]);
    this.canvas().revealWhenDrawn(this.areaOf(added));
    this.renaming.nameAdded(added);
    this.spoken.announce(`Topic added ${where}. Type its name, then press Enter.`);
  }

  protected onDelete(ids: readonly string[]): void {
    this.spoken.remove(ids);
  }

  /** Takes away the topic that was just added, and goes back to where it was added from. */
  private dropAdded(id: string): void {
    this.store.discard();
    if (findTopic(this.store.model(), id)) return;
    const from = this.addedFrom!;
    this.selection.set([from]);
    this.spoken.announce(`New topic removed. ${this.nameOf(from)} selected.`);
  }

  /** A press on the bar is none on the node below it. */
  protected keep(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
  }

  /** The keys of a button belong to it, not to the diagram. */
  protected onBarKey(event: KeyboardEvent): void {
    const { key } = event;
    if (!['Enter', ' ', 'Escape'].includes(key) && !key.startsWith('Arrow')) return;
    event.stopPropagation();
    if (key === 'Escape') {
      event.preventDefault();
      (event.target as HTMLElement).closest<HTMLElement>('f-flow')?.focus({ preventScroll: true });
    }
  }

  private nameOf(id: string): string {
    return this.spoken.nameOf(id);
  }

  private placesWith(ids: readonly string[]): ReadonlyMap<string, Rect> {
    this.view.show(ids);
    return this.layout().elements;
  }

  private areaOf(id: string): Rect {
    return this.layout().elements.get(id)!;
  }
}
