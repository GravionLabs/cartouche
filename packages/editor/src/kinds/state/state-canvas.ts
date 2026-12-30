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
import { GridPreference } from '../../canvas/grid-preference';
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
import { ViewMode } from '../../canvas/view-mode';
import { Selection } from '../../documents/view-state';
import { accentOf } from '../../canvas/accent';
import { cutFrom, DiagramClipboard } from '../diagram-clipboard';
import { announcer, onDiagramKeys } from '../diagram-keys';
import { LineInsert } from '../line-insert';
import { LineTextInPlace } from '../line-text-in-place';
import { droppedElements, markedTarget } from '../nested-changes';
import { moveSelection } from '../move-selection';
import { lineAhead, nextFrom, toldNext } from '../next-element';
import { NextElementButton } from '../next-element-button';
import { type NextElement, NextElementMenu } from '../next-element-menu';
import { RenameField } from '../rename-field';
import { RenameInPlace } from '../rename-in-place';
import {
  addNewState,
  addNextState,
  addStartState,
  addStateAfter,
  changeTransitionLine,
  emptyLine,
  expectsText,
  holdersOf,
  INSERT_TYPES,
  insertState,
  type InsertType,
  isEnd,
  moveTransitionEnd,
  relate,
  removeElements,
  renameState,
  STATE_NESTING,
  moveElements,
  NEXT_TYPES,
  type NextType,
  nextStateOffer,
  transitionLineError,
} from './state-changes';
import { copyText, duplicate, holdsHistory, pasteText } from './state-clipboard';
import {
  ADD_NEXT,
  CHOOSE_NEXT,
  DUPLICATE,
  EDIT_TRANSITION,
  MOVE_SELECTION,
} from './state-shortcuts';
import { stateName, TYPE_TEXTS } from './state-texts';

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

/** The canvas of a state diagram: states as cards, those with others inside as groups. */
@Component({
  selector: 'cx-state-canvas',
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
  templateUrl: './state-canvas.html',
  styleUrls: ['../nested-canvas.css', './state-canvas.css'],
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
  private readonly canvas = viewChild.required(Canvas);
  protected readonly chooseShortcut = CHOOSE_NEXT;
  private readonly nextMenu = viewChild.required<NextElementMenu<NextType>>(NextElementMenu);
  private readonly grid = inject(GridPreference);
  private readonly viewMode = inject(ViewMode);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  protected readonly card = STATE_CARD;

  /** The path of a choice, as the SVG draws it: the corners in the middle of the sides. */
  protected diamond(width: number, height: number): string {
    return `M${width / 2} 0L${width} ${height / 2}L${width / 2} ${height}L0 ${height / 2}Z`;
  }

  /** The state that would take what is being dragged, which is marked. */
  protected readonly target = signal<string | undefined>(undefined);

  /** What a screen reader is told; the canvas says itself what is selected and connected. */
  private readonly spoken = announcer();
  protected readonly announcement = this.spoken.announcement;

  protected readonly renaming = new RenameInPlace<StateDiagram>({
    store: this.store,
    selection: this.selection,
    canvas: () => this.canvas(),
    announce: (message) => this.announce(message),
    // The other pseudostates show no name.
    has: (id) => this.stateOf(id)?.type === 'state',
    nameOf: (id) => this.nameOf(id),
    areaOf: (id) => this.layout().elements.get(id)!,
    rename: renameState,
  });

  constructor() {
    onDiagramKeys(
      [ADD_NEXT, CHOOSE_NEXT, MOVE_SELECTION],
      () => this.canvas().connecting(),
      (shortcut, event) => {
        if (shortcut === MOVE_SELECTION) this.moveSelected(event.key);
        else if (shortcut === CHOOSE_NEXT) this.chooseNext();
        else if (this.empty()) this.addStart();
        else {
          this.renaming.addBeside(addStateAfter, (name, other, source) =>
            toldNext(isEnd(this.store.model(), source))(name, other),
          );
        }
      },
    );
  }

  protected readonly layout = computed(() => layoutStateDiagram(this.store.model()));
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
          .map(({ text, x, y, box }) => ({ key: 'label', text, position: { x, y }, size: box })),
      };
    });
  });

  /** The line `trigger [guard] / action` of a transition, edited where it stands. */
  protected readonly labeling = new LineTextInPlace<StateDiagram>({
    store: this.store,
    selection: this.selection,
    canvas: () => this.canvas(),
    announce: (message) => this.announce(message),
    key: 'label',
    name: 'Transition text',
    shortcut: EDIT_TRANSITION,
    textOf: (model, id) => {
      const transition = model.transitions.find((t) => t.id === id);
      return transition && transitionText(transition);
    },
    startOf: (model, id) => {
      const transition = model.transitions.find((t) => t.id === id);
      return transition ? emptyLine(model, transition) : '';
    },
    lineOf: (id) => this.connections().find((connection) => connection.id === id),
    refusal: transitionLineError,
    change: changeTransitionLine,
  });

  protected readonly empty = computed(() => this.store.model().states.length === 0);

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
    paste: (text) =>
      this.orNoPlace(text, () => pasteText(this.store, text, this.canvas().viewMiddle())),
    duplicate: () => {
      this.renaming.forgetAdded();
      const ids = this.selection.ids();
      const text = copyText(this.store.model(), ids)?.text ?? '';
      return this.orNoPlace(text, () => duplicate(this.store, ids));
    },
    show: ({ ids, area }) => {
      this.selection.set(ids);
      this.canvas().revealWhenDrawn(area, true);
    },
    announce: (message) => this.announce(message),
  });

  private readonly insertMenu = viewChild.required<NextElementMenu<InsertType>>('insertMenu');

  protected readonly inserting = new LineInsert<StateDiagram, InsertType>({
    store: this.store,
    selection: this.selection,
    renaming: this.renaming,
    canvas: () => this.canvas(),
    menu: () => this.insertMenu(),
    lines: () => this.connections(),
    insert: (model, id, what) => insertState(model, id, what),
  });

  protected readonly insertStates: readonly NextElement<InsertType>[] = INSERT_TYPES.map(
    (type) => ({
      type,
      label: TYPE_TEXTS[type],
    }),
  );

  protected readonly menu = {
    entries: (ids: readonly string[]) => this.inserting.entries(ids),
    clipboard: this.clipboard,
    canRename: (id: string) => this.renaming.can(id),
    rename: (id: string) => this.renaming.start(id),
    nameAdded: (id: string) => this.renaming.nameIfNamed(id),
  };

  /** Says why nothing came of a copy whose history has no state to go into. */
  private orNoPlace<T>(text: string, paste: () => T | undefined): T | undefined {
    const before = this.store.model();
    const pasted = paste();
    if (pasted === undefined && this.store.model() === before && holdsHistory(text)) {
      this.announce('No history added: its state is gone or has a history already');
    }
    return pasted;
  }

  /** Alt with an arrow. */
  private moveSelected(key: string): void {
    moveSelection(key, this.grid.gap(), {
      store: this.store,
      ids: this.selection.ids(),
      elements: STATE_NESTING.elements,
      rects: STATE_NESTING.rects,
      move: (diagram, moves) => ({ diagram: moveElements(diagram, moves) }),
      nameOf: STATE_NESTING.nameOf,
      things: 'states',
      reveal: (rect) => this.canvas().reveal(rect, false),
      announce: (message) => this.announce(message),
    });
  }

  protected onKey(event: KeyboardEvent): void {
    this.renaming.onKey(event);
    this.labeling.onKey(event);
    this.clipboard.onDuplicate(event, DUPLICATE);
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

  protected onDraggedOver(drag: CanvasDrag | undefined): void {
    this.target.set(
      drag && !this.store.locked()
        ? markedTarget(STATE_NESTING, this.store.model(), drag)
        : undefined,
    );
  }

  protected onMoved(moves: readonly CanvasMove[]): void {
    let message: string | undefined;
    this.store.apply((model) => {
      const dropped = droppedElements(STATE_NESTING, model, moves);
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
    // What is being typed in another field is kept first.
    this.element.querySelector<HTMLElement>('textarea.rename')?.blur();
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
    this.typeText(added, `Transition ${ends} added`);
  }

  /** Tells of what was added and opens the field for the text of the new transition where one belongs. */
  private typeText(transitionId: string, told: string): void {
    const opens =
      expectsText(this.store.model(), transitionId) && this.labeling.typeAdded(transitionId);
    this.announce(opens ? `${told}. Type its text, then press Enter.` : told);
  }

  protected readonly nextStates: readonly NextElement<NextType>[] = NEXT_TYPES.map((type) => ({
    type,
    label: TYPE_TEXTS[type],
  }));

  /** A transition let go on the empty canvas: asks which state to add there. */
  protected onLineLetGo(line: CanvasOpenLine): void {
    if (this.unchangeable()) return;
    const { menu, reason } = nextStateOffer(this.store.model(), line);
    if (reason) this.announce(`No transition from ${this.nameOf(line.sourceId)}: ${reason}`);
    if (menu) this.nextMenu().open(line, this.element.querySelector<HTMLElement>('f-flow')!);
  }

  /** The state the "+" adds after: nothing follows an end. */
  protected readonly followed = computed(() => {
    const model = this.store.model();
    return nextFrom(
      this.selection.ids(),
      model.direction,
      (id) => (this.stateOf(id) && !isEnd(model, id) ? this.nameOf(id) : undefined),
      'state',
    );
  });

  /** The line the menu was opened for by key or with the "+". */
  private keyed: CanvasOpenLine | undefined;

  /** Shift+N and the "+": asks which state comes after the selected one. */
  protected chooseNext(): void {
    const [id, ...more] = this.selection.ids();
    if (id === undefined || more.length > 0 || !this.stateOf(id) || this.unchangeable()) return;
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
        (model) => addStateAfter(model, sourceId, type),
        toldNext(isEnd(this.store.model(), sourceId)),
      );
      return;
    }
    const gap = this.grid.snap() ? this.grid.gap() : undefined;
    let added: string | undefined;
    this.store.apply((model) => {
      const result = addNextState(model, { sourceId, type, at, gap });
      added = result.id;
      return result.diagram;
    });
    if (added === undefined) return;
    this.selection.set([added]);
    this.canvas().revealWhenDrawn(this.layout().elements.get(added)!);
    const message = `${this.nameOf(added)} added after ${this.nameOf(sourceId)}`;
    const transition = this.store.model().transitions.find((t) => t.to === added)!.id;
    if (!this.renaming.can(added)) {
      this.typeText(transition, message);
      return;
    }
    this.renaming.nameAdded(added, () => this.typeText(transition, `Named ${this.nameOf(added!)}`));
    this.announce(`${message}. Type its name, then press Enter.`);
  }

  private unchangeable(): boolean {
    return this.viewMode.on() || this.store.locked();
  }

  protected onRelinked(change: CanvasRelink): void {
    this.store.apply((model) => moveTransitionEnd(model, change));
  }

  protected addStart(): void {
    this.addFirst(addStartState);
  }

  protected addState(): void {
    this.addFirst(addNewState);
  }

  /** Adds an element to the empty diagram, selects, shows and tells it, and takes the focus. */
  private addFirst(add: (model: StateDiagram) => { diagram: StateDiagram; id?: string }): void {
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

/** The name of a state for screen readers, with what is done in it. */
function labelOf(state: State): string {
  const name = state.type === 'state' ? `State ${stateName(state)}` : stateName(state);
  return [name, ...activityTexts(state)].join(', ').replace(/\s*\n\s*/g, ' ');
}
