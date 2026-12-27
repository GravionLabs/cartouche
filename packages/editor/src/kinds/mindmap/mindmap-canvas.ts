import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  DOCUMENT,
  effect,
  ElementRef,
  inject,
  untracked,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';
import type { Point, Rect } from '@gravionlabs/cartouche-format';
import {
  branchColors,
  layoutMindMap,
  type MindMap,
  NODE_CARD,
  nodeLines,
} from '@gravionlabs/cartouche-mindmap';
import { Canvas } from '../../canvas/canvas';
import type { CanvasConnection, CanvasNode } from '../../canvas/canvas-model';
import { CanvasNodeTemplate } from '../../canvas/canvas-node-template';
import { ViewMode } from '../../canvas/view-mode';
import { DocumentStore } from '../../documents/document-store';
import { Selection } from '../../documents/view-state';
import { accentOf } from '../accent';
import { RenameField } from '../rename-field';
import { RenameInPlace } from '../rename-in-place';
import { mayRun, OPEN_MODAL, type Shortcut, shortcutOf } from '../../shortcuts/shortcuts';
import {
  addTopicBelow,
  addTopicBeside,
  type Direction,
  findTopic,
  renameTopic,
  stepFrom,
} from './mindmap-changes';
import { MindMapSpeech } from './mindmap-speech';
import { ADD_CHILD, ADD_SIBLING, MINDMAP_SHORTCUTS, STEP } from './mindmap-shortcuts';

interface TopicNode extends CanvasNode {
  /** The text as stored, which a field edits. */
  readonly text: string;
  /** The lines the card shows, as the SVG breaks them. */
  readonly shown: string;
  readonly root: boolean;
  readonly width: number;
  readonly height: number;
  readonly accent: string;
}

/** A line of the SVG, without the points it gives twice where it does not turn. */
const pathOf = (route: readonly Point[]): readonly Point[] =>
  route.filter((point, i) => i === 0 || point.x !== route[i - 1]!.x || point.y !== route[i - 1]!.y);

/** The canvas of a mind map: the nodes where the layout puts them, which nothing moves. */
@Component({
  selector: 'cx-mindmap-canvas',
  imports: [Canvas, CanvasNodeTemplate, RenameField],
  templateUrl: './mindmap-canvas.html',
  styleUrl: './mindmap-canvas.css',
  // The styles reach the elements f-flow draws; every rule starts with `cx-mindmap-canvas`.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown)': 'renaming.onKey($event)' },
})
export class MindMapCanvas {
  private readonly store = inject<DocumentStore<MindMap>>(DocumentStore);
  private readonly selection = inject(Selection);
  private readonly viewMode = inject(ViewMode);
  private readonly document = inject(DOCUMENT);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly canvas = viewChild.required(Canvas);

  protected readonly card = NODE_CARD;

  /** What a screen reader is told. */
  private readonly spoken = inject(MindMapSpeech);
  protected readonly announcement = this.spoken.announcement;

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

  protected readonly menu = {
    canRename: (id: string) => this.renaming.can(id),
    rename: (id: string) => this.renaming.start(id),
  };

  /** The node that has the bar to add to it: the only selected one, while it can be changed. */
  protected readonly barNode = computed(() => {
    const [id, ...more] = this.selection.ids();
    const editable = !this.store.locked() && !this.viewMode.on();
    return more.length === 0 && editable ? id : undefined;
  });

  private readonly layout = computed(() => layoutMindMap(this.store.model()));
  private readonly colors = computed(() => branchColors(this.store.model()));

  protected readonly nodes = computed<readonly TopicNode[]>(() => {
    const { elements } = this.layout();
    const { root } = this.store.model();
    const nodes: TopicNode[] = [];
    const visit = (node: MindMap['root']) => {
      const { x, y, width, height } = elements.get(node.id)!;
      const isRoot = node === root;
      nodes.push({
        id: node.id,
        position: { x, y },
        label: `${isRoot ? 'Central topic' : 'Topic'} ${node.text}`,
        draggable: false,
        unconnectable: true,
        text: node.text,
        shown: nodeLines(node.text).join('\n'),
        root: isRoot,
        width,
        height,
        accent: accentOf(isRoot ? root.color : this.colors().get(node.id)),
      });
      node.children.forEach(visit);
    };
    visit(root);
    return nodes;
  });

  /** The lines as the SVG draws them; they are part of the tree and are not selected. */
  protected readonly connections = computed<readonly CanvasConnection[]>(() => {
    const { routes } = this.layout();
    const connections: CanvasConnection[] = [];
    const visit = (parent: MindMap['root']) => {
      for (const child of parent.children) {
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
      const shortcut = shortcutOf(event, MINDMAP_SHORTCUTS);
      if (shortcut) this.onTreeKey(shortcut, event);
    };
    this.document.addEventListener('keydown', onKey, true);
    inject(DestroyRef).onDestroy(() => this.document.removeEventListener('keydown', onKey, true));
    // DOM focus stays on the diagram; this tells which topic a screen reader is at.
    effect(() => {
      const [id, ...more] = this.selection.ids();
      untracked(() =>
        this.canvas().afterSorted(() => this.describeActive(more.length ? undefined : id)),
      );
    });
  }

  /** Enter, Tab and the arrows, for the one selected topic. */
  private onTreeKey(shortcut: Shortcut, event: KeyboardEvent): void {
    const target = event.target as Element;
    // Not the keys of a button, a menu or the minimap.
    const inDiagram = this.element.contains(target) && target.matches('f-flow, .f-node');
    // Tab is taken only in the diagram, so that it moves on from anywhere else.
    if (!inDiagram && (target !== this.document.body || shortcut === ADD_CHILD)) return;
    const [id, ...more] = this.selection.ids();
    if (id === undefined || more.length > 0 || !findTopic(this.store.model(), id)) return;
    if (shortcut !== STEP && (this.store.locked() || this.viewMode.on())) return;
    if (this.document.querySelector(OPEN_MODAL)) return;
    event.preventDefault();
    event.stopPropagation();
    if (!mayRun(event, shortcut, this.document)) return;
    if (shortcut === STEP) this.step(id, event.key as Direction);
    else if (shortcut === ADD_SIBLING && id !== this.store.model().root.id) this.addBeside(id);
    else this.addBelow(id);
  }

  private step(from: string, direction: Direction): void {
    const to = stepFrom(this.store.model(), this.layout().elements, from, direction);
    if (to === undefined) return;
    this.selection.set([to]);
    const root = to === this.store.model().root.id;
    this.spoken.announce(`${root ? 'Central topic' : 'Topic'} ${this.nameOf(to)}`);
  }

  private describeActive(id: string | undefined): void {
    const flow = this.element.querySelector('f-flow');
    const node = [...this.element.querySelectorAll('.f-node')].find(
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

  private areaOf(id: string): Rect {
    return this.layout().elements.get(id)!;
  }
}
