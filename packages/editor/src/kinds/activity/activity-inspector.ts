import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  linkedSignal,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';
import type { NodeColor } from '@gravionlabs/cartouche-format';
import { NgTemplateOutlet } from '@angular/common';
import {
  ACTIVITY_NODE_TYPES,
  type ActivityDiagram,
  type ActivityFlow,
  type ActivityLane,
  type ActivityNode,
  type ActivityNodeChanges,
  type ActivityNodeType,
  changeActivityFlow,
  changeActivityNode,
  addActivityLane,
  mayHaveActivityName,
  moveActivityLane,
  removeActivityLane,
  renameActivityLane,
} from '@gravionlabs/cartouche-uml';
import { DocumentStore } from '../../documents/document-store';
import { Selection } from '../../documents/view-state';
import { HOST } from '../../host/host-token';
import { ColorSwatches } from '../../inspector/color-swatches';
import { commonValue } from '../../inspector/common-value';
import { InspectorFrame } from '../../inspector/inspector-frame';
import { InspectorSection } from '../../inspector/inspector-section';
import { SeveralColorSection } from '../../inspector/several-color-section';
import { Icon } from '../../shell/icon';
import { announcer } from '../diagram-keys';
import { removeElements, renameNode, setLane, typeChangeLoss } from './activity-changes';
import { laneName, nodeName, TYPE_TEXTS } from './activity-texts';

// Material Icons (Apache 2.0): "schema", "crop_square", "trending_flat" and "select_all".
const ICONS = {
  diagram: 'M14 9v2h-3V9H8.5V7H11V1H4v6h2.5v2H4v6h2.5v2H4v6h7v-6H8.5v-2H11v-2h3v2h7V9z',
  node: 'M18 4H6c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 14H6V6h12v12z',
  flow: 'M22 12l-4-4v3H3v2h15v3z',
  several:
    'M3 5h2V3c-1.1 0-2 .9-2 2zm0 8h2v-2H3v2zm4 8h2v-2H7v2zM3 9h2V7H3v2zm10-6h-2v2h2V3zm6 0v2h2c0-1.1-.9-2-2-2zM5 21v-2H3c0 1.1.9 2 2 2zm-2-4h2v-2H3v2zM9 3H7v2h2V3zm2 18h2v-2h-2v2zm8-8h2v-2h-2v2zm0 8c1.1 0 2-.9 2-2h-2v2zm0-12h2V7h-2v2zm0 8h2v-2h-2v2zm-4 4h2v-2h-2v2zm0-16h2V3h-2v2zM7 17h10V7H7v10zm2-8h6v6H9V9z',
} as const;

/** The ends of a flow; no flow leaves an end or leads into a start. */
const ENDS = [
  { end: 'from', text: 'From', never: 'final' },
  { end: 'to', text: 'To', never: 'initial' },
] as const;

/** A node to choose. */
interface Option {
  readonly id: string;
  readonly text: string;
  /** What is stored although it is not allowed: shown, but not to be chosen. */
  readonly refused?: boolean;
}

/** A lane in the list and in the choice of the lane of a node. */
interface LaneEntry {
  readonly id: string;
  readonly name: string;
  /** How it is called; with its id when the name is not enough. */
  readonly title: string;
}

/** An entry of the choice of the lane of the selected nodes. */
interface LaneOption {
  /** Tells the entries apart; an id of a lane can be any text. */
  readonly key: string;
  /** The id of a lane, `''` for none. */
  readonly value: string;
  readonly text: string;
  readonly selected: boolean;
  /** Says what holds, but is not to be chosen. */
  readonly refused?: boolean;
}

/** A text as a field of one line holds it. */
const oneLine = (text: string): string => text.replace(/[\r\n]/g, '');

type Shown =
  | { readonly type: 'diagram'; readonly name: string }
  | { readonly type: 'node'; readonly element: ActivityNode }
  | { readonly type: 'flow'; readonly element: ActivityFlow }
  | { readonly type: 'several'; readonly count: number };

/**
 * The fields of the selected node or flow, of several the lane and color of their nodes, and else the name and
 * the lanes of the diagram.
 */
@Component({
  selector: 'cx-activity-inspector',
  imports: [
    ColorSwatches,
    Icon,
    InspectorFrame,
    InspectorSection,
    NgTemplateOutlet,
    SeveralColorSection,
  ],
  templateUrl: './activity-inspector.html',
  styles: `
    /* Read by screen readers, not seen. */
    cx-activity-inspector .announcement {
      position: absolute;
      width: 1px;
      height: 1px;
      margin: -1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
  `,
  // The rule names the host element, which emulated styles do not match.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ActivityInspector {
  private readonly store = inject<DocumentStore<ActivityDiagram>>(DocumentStore);
  private readonly selection = inject(Selection);
  private readonly host = inject(HOST);
  private readonly injector = inject(Injector);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  protected readonly icons = ICONS;
  protected readonly types = TYPE_TEXTS;
  protected readonly nodeTypes = ACTIVITY_NODE_TYPES;
  protected readonly ends = ENDS;
  protected readonly nodeName = nodeName;
  protected readonly mayHaveName = mayHaveActivityName;

  protected readonly shown = computed<Shown>(() => {
    const { name, nodes, flows } = this.store.model();
    const found = this.selection.ids().flatMap((id): Shown[] => {
      const node = nodes.find((n) => n.id === id);
      if (node) return [{ type: 'node', element: node }];
      const flow = flows.find((f) => f.id === id);
      return flow ? [{ type: 'flow', element: flow }] : [];
    });
    if (found.length > 1) return { type: 'several', count: found.length };
    return found[0] ?? { type: 'diagram', name };
  });

  /** What is shown, as a list: another element gets fields of its own. */
  protected readonly key = computed(() => {
    const shown = this.shown();
    return [shown.type === 'diagram' || shown.type === 'several' ? shown.type : shown.element.id];
  });

  /** How each node is called in the lists; with its id when the name is not enough. */
  private readonly titles = computed<ReadonlyMap<string, string>>(() => {
    const { nodes } = this.store.model();
    const count = new Map<string, number>();
    for (const node of nodes) count.set(nodeName(node), (count.get(nodeName(node)) ?? 0) + 1);
    return new Map(
      nodes.map((node) => {
        const name = nodeName(node);
        return [node.id, count.get(name)! > 1 ? `${name} (${node.id})` : name];
      }),
    );
  });

  protected readonly lanes = computed<readonly LaneEntry[]>(() => {
    const { lanes = [] } = this.store.model();
    const names = lanes.map(laneName);
    return lanes.map(({ id }, i) => {
      const name = names[i]!;
      const unique = names.indexOf(name) === names.lastIndexOf(name);
      return { id, name: lanes[i]!.name, title: unique ? name : `${name} (${id})` };
    });
  });

  private readonly selectedNodes = computed<readonly ActivityNode[]>(() => {
    const ids = new Set(this.selection.ids());
    return this.store.model().nodes.filter(({ id }) => ids.has(id));
  });

  /**
   * "None" and the lanes. Before them "Mixed" when the lanes of the selected nodes differ, after
   * them the lane they name and the diagram does not have. `undefined` without a selected node.
   */
  protected readonly laneOptions = computed<readonly LaneOption[] | undefined>(() => {
    const values = new Set(this.selectedNodes().map(({ lane }) => lane ?? ''));
    if (values.size === 0) return undefined;
    const value = values.size === 1 ? [...values][0] : undefined;
    const known: readonly LaneOption[] = [
      { key: 'none', value: '', text: 'None', selected: value === '' },
      ...this.lanes().map(({ id, title }) => ({
        key: `lane ${id}`,
        value: id,
        text: title,
        selected: value === id,
      })),
    ];
    if (value === undefined) {
      return [{ key: 'mixed', value: '', text: 'Mixed', selected: true, refused: true }, ...known];
    }
    if (known.some((option) => option.value === value)) return known;
    const text = `${value} (unknown)`;
    return [...known, { key: 'unknown', value, text, selected: true, refused: true }];
  });

  private readonly spoken = announcer();
  protected readonly announcement = this.spoken.announcement;

  /** The nodes each end of the selected flow can be at. */
  protected readonly endNodes = computed<Readonly<Record<'from' | 'to', readonly Option[]>>>(() => {
    const shown = this.shown();
    if (shown.type !== 'flow') return { from: [], to: [] };
    const { nodes } = this.store.model();
    const at = ({ end, never }: (typeof ENDS)[number]): readonly Option[] => {
      const chosen = shown.element[end];
      const options: Option[] = nodes
        .filter((node) => node.type !== never)
        .map(({ id }) => ({ id, text: this.titleOf(id) }));
      return options.some(({ id }) => id === chosen)
        ? options
        : [...options, { id: chosen, text: this.titleOf(chosen), refused: true }];
    };
    return { from: at(ENDS[0]), to: at(ENDS[1]) };
  });

  /** The flows out of the selected node. */
  protected readonly outgoing = computed<readonly ActivityFlow[]>(() => {
    const shown = this.shown();
    if (shown.type !== 'node') return [];
    return this.store.model().flows.filter(({ from }) => from === shown.element.id);
  });

  /** The selected node and its type: what a question about a new type belongs to. */
  private readonly typed = computed(() => {
    const shown = this.shown();
    return shown.type === 'node' ? JSON.stringify([shown.element.id, shown.element.type]) : '';
  });

  /** Whether the node becomes an action as soon as it is given a name. */
  protected readonly naming = linkedSignal<string, boolean>({
    source: this.typed,
    computation: () => false,
  });
  /** Whether that name was asked for in vain. */
  protected readonly unnamed = linkedSignal<boolean, boolean>({
    source: this.naming,
    computation: () => false,
  });

  private readonly newName = viewChild<ElementRef<HTMLInputElement>>('newName');
  private readonly typeField = viewChild<ElementRef<HTMLSelectElement>>('type');

  constructor() {
    effect(() => this.newName()?.nativeElement.focus());
  }

  protected titleOf(id: string): string {
    return this.titles().get(id) ?? id;
  }

  /** Asks before something is lost, and for the name an action needs. */
  protected async setType(node: ActivityNode, field: HTMLSelectElement): Promise<void> {
    const type = field.value as ActivityNodeType;
    this.naming.set(false);
    if (type === node.type || this.store.locked()) {
      field.value = node.type;
      return;
    }
    if (type === 'action' && !node.name) {
      this.naming.set(true);
      return;
    }
    const loss = typeChangeLoss(this.store.model(), node.id, type);
    if (loss !== undefined) {
      const answer = await this.host.confirm({
        title: 'Change type',
        message: loss,
        answers: [
          { id: 'change', label: 'Change type' },
          { id: 'cancel', label: 'Cancel' },
        ],
      });
      if (answer !== 'change') {
        field.value = node.type;
        return;
      }
    }
    this.setNode(node.id, { type });
  }

  protected makeAction(event: Event, id: string, field: HTMLInputElement): void {
    event.preventDefault();
    const name = field.value.trim();
    if (!name) {
      this.unnamed.set(true);
      field.focus();
      return;
    }
    this.typeField()?.nativeElement.focus();
    this.setNode(id, { type: 'action', name });
  }

  protected keepType(event: Event, node: ActivityNode): void {
    event.preventDefault();
    event.stopPropagation();
    this.naming.set(false);
    const select = this.typeField()?.nativeElement;
    if (!select) return;
    select.value = node.type;
    select.focus();
  }

  // A field of one line drops the line breaks of its text. Saving with the keyboard commits also a
  // field nobody typed in, which must not change the model.

  /** A field that was emptied although it is needed gets its value back. */
  protected setName(id: string, field: HTMLInputElement): void {
    const name = () => this.store.model().nodes.find((n) => n.id === id)?.name ?? '';
    if (field.value === oneLine(name())) return;
    this.store.apply((model) => renameNode(model, id, field.value));
    field.value = oneLine(name());
  }

  protected setDescription(node: ActivityNode, value: string): void {
    if (value === (node.description ?? '')) return;
    this.setNode(node.id, { description: value.trim() });
  }

  protected setNode(id: string, changes: ActivityNodeChanges): void {
    this.store.apply((model) => changeActivityNode(model, id, changes));
  }

  protected setEnd(id: string, end: (typeof ENDS)[number]['end'], nodeId: string): void {
    this.store.apply((model) => changeActivityFlow(model, id, { [end]: nodeId }));
  }

  protected setGuard(flow: ActivityFlow, value: string): void {
    if (value === oneLine(flow.guard ?? '')) return;
    this.store.apply((model) => changeActivityFlow(model, flow.id, { guard: value.trim() }));
  }

  protected chooseLane(field: HTMLSelectElement): void {
    const ids = this.selectedNodes().map(({ id }) => id);
    let message: string | undefined;
    const changed = this.apply((model) => {
      const result = setLane(model, ids, field.value || undefined);
      message = result.message;
      return result.diagram;
    });
    if (changed && message) this.spoken.announce(message);
    // A locked document takes no change; the field says again what holds.
    else field.selectedIndex = this.laneOptions()?.findIndex((option) => option.selected) ?? 0;
  }

  /** The field is emptied for the next lane and keeps the focus. */
  protected addLane(event: Event, field: HTMLInputElement): void {
    event.preventDefault();
    const name = field.value.trim();
    field.focus();
    if (!name || !this.apply((model) => addActivityLane(model, name))) return;
    field.value = '';
    this.spoken.announce(`Lane ${laneName({ name })} added`);
    // The new lane can push the field below the visible part of the panel; jsdom does not scroll.
    afterNextRender(() => field.scrollIntoView?.({ block: 'nearest' }), {
      injector: this.injector,
    });
  }

  /** A field that was emptied gets its value back. */
  protected renameLane({ id, name }: ActivityLane, field: HTMLInputElement): void {
    if (field.value === oneLine(name)) return;
    const next = field.value.trim();
    if (this.apply((model) => renameActivityLane(model, id, next))) {
      this.spoken.announce(`Lane ${laneName({ name })} renamed to ${laneName({ name: next })}`);
    }
    field.value = oneLine(this.lanes().find((lane) => lane.id === id)?.name ?? name);
  }

  /** The focus stays on the button, or goes to the other one when the lane is at an end. */
  protected moveLane({ id, name }: ActivityLane, from: number, by: -1 | 1): void {
    const to = from + by;
    if (!this.apply((model) => moveActivityLane(model, id, to))) return;
    const count = this.lanes().length;
    const way = by < 0 ? 'up' : 'down';
    this.spoken.announce(`Lane ${laneName({ name })} moved ${way}, now ${to + 1} of ${count}`);
    const atEnd = to === 0 || to === count - 1;
    this.focusInLane(to, atEnd ? (by < 0 ? 'down' : 'up') : way);
  }

  /** The focus goes to where the next one is removed, or without any to the field that adds. */
  protected removeLane({ id, name }: ActivityLane, at: number): void {
    const nodes = this.store.model().nodes.filter((node) => node.lane === id).length;
    if (!this.apply((model) => removeActivityLane(model, id))) return;
    const kept = nodes === 0 ? '' : `, its ${nodes === 1 ? 'node is' : `${nodes} nodes are`} kept`;
    this.spoken.announce(`Lane ${laneName({ name })} removed${kept}`);
    this.focusInLane(Math.min(at, this.lanes().length - 1), 'remove');
  }

  /** Whether that changed the diagram, which a locked document and a change to nothing do not. */
  private apply(change: (model: ActivityDiagram) => ActivityDiagram): boolean {
    const before = this.store.model();
    this.store.apply(change);
    return this.store.model() !== before;
  }

  /** After the list is drawn anew, as moving an element takes the focus from it. */
  private focusInLane(index: number, action: 'up' | 'down' | 'remove'): void {
    afterNextRender(
      () => {
        const row = this.element.querySelectorAll('.lane')[index];
        const target = row
          ? row.querySelector<HTMLElement>(`[data-action="${action}"]`)
          : this.element.querySelector<HTMLElement>('[name="new-lane"]');
        target?.focus();
      },
      { injector: this.injector },
    );
  }

  /** The color of several selected nodes. */
  protected readonly severalColor = computed(() =>
    commonValue(this.selectedNodes(), ({ color }) => color),
  );

  /** Colors all of them, as one undo step. */
  protected setColors(color: NodeColor | undefined): void {
    const ids = this.selectedNodes().map(({ id }) => id);
    this.store.apply((model) =>
      ids.reduce((next, id) => changeActivityNode(next, id, { color }), model),
    );
  }

  protected remove(): void {
    const ids = this.selection.ids();
    this.store.apply((model) => removeElements(model, ids));
    this.selection.clear();
  }

  protected close(): void {
    this.selection.clear();
  }
}
