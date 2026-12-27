import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  DOCUMENT,
  ElementRef,
  inject,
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
import { announcer } from '../diagram-keys';
import { RenameField } from '../rename-field';
import { RenameInPlace } from '../rename-in-place';
import {
  addTopicBelow,
  addTopicBeside,
  findTopic,
  removeTopics,
  renameTopic,
} from './mindmap-changes';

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

  /** What a screen reader is told; the canvas says itself what is selected. */
  private readonly spoken = announcer();
  protected readonly announcement = this.spoken.announcement;

  protected readonly renaming = new RenameInPlace<MindMap>({
    store: this.store,
    selection: this.selection,
    canvas: () => this.canvas(),
    announce: (message) => this.spoken.announce(message),
    has: (id) => findTopic(this.store.model(), id) !== undefined,
    nameOf: (id) => this.nameOf(id),
    areaOf: (id) => this.areaOf(id),
    rename: renameTopic,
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
    const onTab = (event: KeyboardEvent) => {
      if (event.key === 'Tab') this.tabIntoBar(event);
    };
    this.document.addEventListener('keydown', onTab, true);
    inject(DestroyRef).onDestroy(() => this.document.removeEventListener('keydown', onTab, true));
  }

  protected addBelow(id: string): void {
    this.add((model) => addTopicBelow(model, id), `below ${this.nameOf(id)}`);
  }

  protected addBeside(id: string): void {
    this.add((model) => addTopicBeside(model, id), `beside ${this.nameOf(id)}`);
  }

  /** Adds a node, selects it, shows it and opens the field of its name. */
  private add(change: (model: MindMap) => { diagram: MindMap; id?: string }, where: string): void {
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
    this.selection.set([added]);
    this.canvas().revealWhenDrawn(this.areaOf(added));
    this.renaming.nameAdded(added);
    this.spoken.announce(`Topic added ${where}. Type its name, then press Enter.`);
  }

  protected onDelete(ids: readonly string[]): void {
    const before = this.store.model();
    this.store.apply((model) => removeTopics(model, ids));
    if (this.store.model() !== before) this.selection.clear();
    else if (!this.store.locked() && ids.includes(before.root.id)) {
      this.spoken.announce('The central topic cannot be deleted');
    }
  }

  /** Tab from the diagram goes to the bar of the selected node first. */
  private tabIntoBar(event: KeyboardEvent): void {
    if (event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return;
    const target = event.target as HTMLElement;
    if (!target.matches('f-flow') || !this.element.contains(target)) return;
    const first = target.querySelector<HTMLElement>('.topic-bar button');
    if (!first) return;
    event.preventDefault();
    first.focus({ preventScroll: true });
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
    const text = findTopic(this.store.model(), id)?.text ?? '';
    return nodeLines(text).join(' ');
  }

  private areaOf(id: string): Rect {
    return this.layout().elements.get(id)!;
  }
}
