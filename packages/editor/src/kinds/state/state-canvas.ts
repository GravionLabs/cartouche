import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DOCUMENT,
  effect,
  ElementRef,
  inject,
  signal,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import {
  activityTexts,
  CLASS_MARKERS,
  drawStateTransitions,
  layoutStateDiagram,
  nestingOf,
  type State,
  STATE_CARD,
  type StateDiagram,
  stateAncestorsOf,
  stateSize,
  transitionText,
} from '@gravionlabs/cartouche-uml';
import { HxButton } from '@gravionlabs/helix-ui';
import { Canvas } from '../../canvas/canvas';
import type {
  CanvasConnection,
  CanvasDrag,
  CanvasGroup,
  CanvasLink,
  CanvasMove,
  CanvasNode,
  CanvasRelink,
} from '../../canvas/canvas-model';
import { CanvasGroupTemplate, CanvasNodeTemplate } from '../../canvas/canvas-node-template';
import { DocumentStore } from '../../documents/document-store';
import { Selection } from '../../documents/view-state';
import { mayRun, shortcutById, shortcutOf } from '../../shortcuts/shortcuts';
import { accentOf } from '../accent';
import { DiagramClipboard } from '../diagram-clipboard';
import { announcer, onDiagramKeys } from '../diagram-keys';
import {
  addNewState,
  addStateBeside,
  changingParent,
  dropElements,
  dropTarget,
  holdersOf,
  moveTransitionEnd,
  parentChangeText,
  relate,
  removeElements,
  renameState,
} from './state-changes';
import { copyText, duplicate, pasteText } from './state-clipboard';
import { ADD_BESIDE, DUPLICATE } from './state-shortcuts';
import { stateName } from './state-texts';

/** What a card and the frame of a state with others inside show. */
interface Content {
  readonly source: State;
  /** The rows of the name, as the SVG shows them. */
  readonly name: string;
  /** The rows below the name. */
  readonly activities: string;
  /** Only for a state with a color of its own. */
  readonly accent: string | undefined;
}

interface StateNode extends CanvasNode, Content {
  readonly width: number;
  readonly height: number;
}

interface StateGroup extends CanvasGroup, Content {
  /** The height of the name and activities, above what lies inside. */
  readonly headHeight: number;
}

const RENAME = shortcutById('rename')!;

/** The canvas of a state diagram: states as cards, those with others inside as groups. */
@Component({
  selector: 'cx-state-canvas',
  imports: [Canvas, CanvasGroupTemplate, CanvasNodeTemplate, HxButton, NgTemplateOutlet],
  templateUrl: './state-canvas.html',
  styleUrl: './state-canvas.css',
  // The styles reach the elements f-flow draws; every rule starts with `cx-state-canvas`.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:keydown)': 'onKey($event)',
    '(document:copy)': 'clipboard.onCopy($event)',
    '(document:cut)': 'clipboard.onCut($event)',
    '(document:paste)': 'clipboard.onPaste($event)',
  },
})
export class StateCanvas {
  private readonly store = inject<DocumentStore<StateDiagram>>(DocumentStore);
  private readonly selection = inject(Selection);
  private readonly document = inject(DOCUMENT);
  private readonly canvas = viewChild.required(Canvas);
  private readonly nameField = viewChild<ElementRef<HTMLTextAreaElement>>('nameField');

  protected readonly card = STATE_CARD;

  /** The state whose name is being typed on the canvas. */
  protected readonly renaming = signal<string | undefined>(undefined);

  /** The state that would take what is being dragged, which is marked. */
  protected readonly target = signal<string | undefined>(undefined);

  /** What a screen reader is told; the canvas says itself what is selected and connected. */
  private readonly spoken = announcer();
  protected readonly announcement = this.spoken.announcement;

  /** The model right after a state was added by key: its name then belongs to the same step. */
  private added: StateDiagram | undefined;

  constructor() {
    onDiagramKeys(
      [ADD_BESIDE],
      () => this.canvas().connecting(),
      () => this.addBeside(),
    );
    effect(() => {
      const field = this.nameField()?.nativeElement;
      // The canvas has brought it into view; the browser would scroll the drawing area instead.
      field?.focus({ preventScroll: true });
      field?.select();
    });
  }

  private readonly layout = computed(() => layoutStateDiagram(this.store.model()));
  private readonly nesting = computed(() => nestingOf(this.store.model().states));
  private readonly holders = computed(() => holdersOf(this.store.model()));

  private content(state: State): Content {
    return {
      source: state,
      name: state.name ?? '',
      activities: activityTexts(state).join('\n'),
      accent: state.color === undefined ? undefined : accentOf(state.color),
    };
  }

  /** The id of the group a state lies in. */
  private parentOf({ id }: State): string | undefined {
    return this.nesting().parentOf.get(id);
  }

  protected readonly nodes = computed<readonly StateNode[]>(() => {
    const { elements } = this.layout();
    const holders = this.holders();
    return this.store
      .model()
      .states.filter(({ id }) => !holders.has(id))
      .map((state) => {
        const { x, y, width, height } = elements.get(state.id)!;
        return {
          ...this.content(state),
          id: state.id,
          position: { x, y },
          parentId: this.parentOf(state),
          label: labelOf(state),
          width,
          height,
        };
      });
  });

  /** The outer ones first, so that what lies in them is on top. */
  protected readonly groups = computed<readonly StateGroup[]>(() => {
    const diagram = this.store.model();
    const { elements } = this.layout();
    const holders = this.holders();
    return diagram.states
      .filter(({ id }) => holders.has(id))
      .map((state) => ({ state, depth: stateAncestorsOf(this.nesting(), state.id).length }))
      .sort((a, b) => a.depth - b.depth)
      .map(({ state }) => {
        const { x, y, width, height } = elements.get(state.id)!;
        return {
          ...this.content(state),
          id: state.id,
          position: { x, y },
          size: { width, height },
          parentId: this.parentOf(state),
          label: `${labelOf(state)}, with states inside`,
          headHeight: stateSize(state, true).height,
        };
      });
  });

  protected readonly markers = { arrow: CLASS_MARKERS.arrow };

  /** The transitions as the SVG draws them: the same lines and texts in the same places. */
  protected readonly connections = computed<readonly CanvasConnection[]>(() => {
    const diagram = this.store.model();
    const { transitions, texts } = drawStateTransitions(diagram, this.layout());
    const names = new Map(diagram.states.map((s) => [s.id, stateName(s)]));
    return transitions.map(({ transition, points }) => {
      const { id, from, to } = transition;
      return {
        id,
        sourceId: from,
        targetId: to,
        path: points,
        endMarker: 'arrow',
        label: [
          `Transition from ${names.get(from)} to ${names.get(to)}`,
          transitionText(transition).replace(/\s*\n\s*/g, ' '),
        ]
          .filter(Boolean)
          .join(', '),
        texts: texts
          .filter((text) => text.transitionId === id)
          .map(({ text, x, y }) => ({ key: 'label', text, position: { x, y } })),
      };
    });
  });

  protected readonly empty = computed(() => this.store.model().states.length === 0);

  protected readonly clipboard = new DiagramClipboard({
    document: inject(DOCUMENT),
    element: inject<ElementRef<HTMLElement>>(ElementRef).nativeElement,
    locked: () => this.store.locked(),
    busy: () => this.canvas().connecting(),
    copy: () => copyText(this.store.model(), this.selection.ids()),
    cut: ({ ids }) => {
      this.store.apply((model) => removeElements(model, ids));
      this.selection.clear();
    },
    paste: (text) => pasteText(this.store, text, this.canvas().viewMiddle()),
    duplicate: () => {
      this.added = undefined;
      return duplicate(this.store, this.selection.ids());
    },
    show: ({ ids, area }) => {
      this.selection.set(ids);
      this.canvas().revealWhenDrawn(area, true);
    },
    announce: (message) => this.announce(message),
  });

  protected onKey(event: KeyboardEvent): void {
    this.startRename(event);
    this.clipboard.onDuplicate(event, DUPLICATE);
  }

  private addBeside(): void {
    const [selected, ...more] = this.selection.ids();
    const beside = selected === undefined ? undefined : this.stateOf(selected);
    if (!beside || more.length > 0) return;
    let id: string | undefined;
    this.store.apply((model) => {
      const result = addStateBeside(model, beside.id);
      id = result.id;
      return result.diagram;
    });
    if (id === undefined) return;
    this.added = this.store.model();
    this.selection.set([id]);
    this.canvas().revealWhenDrawn(this.layout().elements.get(id)!);
    // Only then the field: the flow sorts a new card among the others, which takes its focus.
    this.canvas().afterSorted(() => this.renaming.set(id));
    const name = this.nameOf(id);
    this.announce(`${name} added beside ${stateName(beside)}. Type its name, then press Enter.`);
  }

  private startRename(event: KeyboardEvent): void {
    const shortcut = shortcutOf(event, [RENAME]);
    if (!shortcut || !mayRun(event, shortcut, this.document)) return;
    const [id, ...more] = this.selection.ids();
    if (id === undefined || more.length > 0 || !this.stateOf(id)) return;
    event.preventDefault();
    this.editName(id);
  }

  /** A double click on a name does what F2 does to the selection. */
  protected renameAt(event: MouseEvent, id: string): void {
    // f-flow zooms in on a double click outside a node, as on the name of a group.
    event.stopPropagation();
    // With a modifier the clicks change the selection.
    if (event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (this.store.locked() || !this.canvas().doubleClicked()) return;
    this.selection.set([id]);
    this.editName(id);
  }

  private editName(id: string): void {
    this.canvas().reveal(this.layout().elements.get(id)!, false);
    this.renaming.set(id);
  }

  private stateOf(id: string): State | undefined {
    return this.store.model().states.find((s) => s.id === id);
  }

  private nameOf(id: string): string {
    const state = this.stateOf(id);
    return state ? stateName(state) : '';
  }

  private announce(message: string): void {
    this.spoken.announce(message);
  }

  /** Enter and leaving the field keep the name, Escape does not; Shift+Enter breaks the line. */
  protected onRenameKey(event: KeyboardEvent, id: string): void {
    const field = event.target as HTMLTextAreaElement;
    // Save and Open go on to the editor, with the name as typed.
    if ((event.ctrlKey || event.metaKey) && ['s', 'o'].includes(event.key.toLowerCase())) {
      this.rename(id, field.value);
      return;
    }
    // Arrows, space and delete are for the text, not for the canvas.
    event.stopPropagation();
    if (event.key !== 'Escape' && (event.key !== 'Enter' || event.shiftKey)) return;
    event.preventDefault();
    const back = field.closest<HTMLElement>('.f-group') ?? field.closest<HTMLElement>('f-flow');
    if (event.key === 'Enter') this.rename(id, field.value);
    else {
      this.renaming.set(undefined);
      this.added = undefined;
      this.announce(`Name kept: ${this.nameOf(id)}`);
    }
    back?.focus({ preventScroll: true });
  }

  /** As {@link rename}, but the field stays. */
  protected previewRename(id: string, name: string): void {
    this.store.apply((model) => renameState(model, id, name));
  }

  protected rename(id: string, name: string): void {
    if (this.renaming() !== id) return;
    this.renaming.set(undefined);
    const change = (model: StateDiagram) => renameState(model, id, name);
    // Only while nothing else has happened since the state was added.
    if (this.added === this.store.model()) this.store.amend(change);
    else this.store.apply(change);
    this.added = undefined;
    this.announce(`Named ${this.nameOf(id)}`);
  }

  protected onDraggedOver(drag: CanvasDrag | undefined): void {
    if (!drag || this.store.locked()) {
      this.target.set(undefined);
      return;
    }
    const model = this.store.model();
    const target = dropTarget(model, drag.ids, drag.at);
    this.target.set(changingParent(model, drag.ids, target).length > 0 ? target : undefined);
  }

  protected onMoved(moves: readonly CanvasMove[]): void {
    let message: string | undefined;
    this.store.apply((model) => {
      const next = dropElements(model, moves);
      const at = moves.find((move) => move.at)?.at;
      if (at && next !== model) {
        const ids = moves.map(({ id }) => id);
        message = parentChangeText(model, ids, dropTarget(model, ids, at));
      }
      return next;
    });
    if (message) this.announce(message);
  }

  protected onDelete(ids: readonly string[]): void {
    this.store.apply((model) => removeElements(model, ids));
    this.selection.clear();
  }

  protected onConnect(link: CanvasLink): void {
    let added: string | undefined;
    this.store.apply((model) => {
      const result = relate(model, link);
      added = result.id;
      return result.diagram;
    });
    const ends = `from ${this.nameOf(link.sourceId)} to ${this.nameOf(link.targetId)}`;
    // Nothing leads into a start or out of an end.
    if (added === undefined) {
      this.announce(`No transition ${ends}`);
      return;
    }
    this.selection.set([added]);
    this.announce(`Transition ${ends} added`);
  }

  protected onRelinked(change: CanvasRelink): void {
    this.store.apply((model) => moveTransitionEnd(model, change));
  }

  protected addState(): void {
    let added: string | undefined;
    this.store.apply((model) => {
      const result = addNewState(model);
      added = result.id;
      return result.diagram;
    });
    if (added === undefined) return;
    this.selection.set([added]);
    this.canvas().fitWhenDrawn();
  }
}

/** The name of a state for screen readers, with what is done in it. */
function labelOf(state: State): string {
  const name = state.type === 'state' ? `State ${stateName(state)}` : stateName(state);
  return [name, ...activityTexts(state)].join(', ').replace(/\s*\n\s*/g, ' ');
}
