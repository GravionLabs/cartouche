import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  linkedSignal,
  ViewEncapsulation,
} from '@angular/core';
import type { NodeColor } from '@gravionlabs/cartouche-format';
import {
  allowedStateParents,
  allowedStateTypes,
  changeState,
  changeTransition,
  parseTransitionLine,
  type State,
  type StateChanges,
  type StateDiagram,
  STATE_TYPES,
  type StateType,
  type Transition,
  type TransitionChanges,
  transitionText,
} from '@gravionlabs/cartouche-uml';
import { DocumentStore } from '../../documents/document-store';
import { Selection } from '../../documents/view-state';
import { ColorSwatches } from '../../inspector/color-swatches';
import { commonValue } from '../../inspector/common-value';
import { InspectorFrame } from '../../inspector/inspector-frame';
import { InspectorSection } from '../../inspector/inspector-section';
import { SeveralColorSection } from '../../inspector/several-color-section';
import { announcer } from '../diagram-keys';
import { chosenParent, parentChoiceOf } from '../nested-changes';
import { NestingSection } from '../nesting-section';
import { emptyLine, removeElements, renameState, STATE_NESTING } from './state-changes';
import { stateName, TYPE_TEXTS } from './state-texts';

// Material Icons (Apache 2.0): "schema", "crop_square", "trending_flat" and "select_all".
const ICONS = {
  diagram: 'M14 9v2h-3V9H8.5V7H11V1H4v6h2.5v2H4v6h2.5v2H4v6h7v-6H8.5v-2H11v-2h3v2h7V9z',
  state:
    'M18 4H6c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 14H6V6h12v12z',
  transition: 'M22 12l-4-4v3H3v2h15v3z',
  several:
    'M3 5h2V3c-1.1 0-2 .9-2 2zm0 8h2v-2H3v2zm4 8h2v-2H7v2zM3 9h2V7H3v2zm10-6h-2v2h2V3zm6 0v2h2c0-1.1-.9-2-2-2zM5 21v-2H3c0 1.1.9 2 2 2zm-2-4h2v-2H3v2zM9 3H7v2h2V3zm2 18h2v-2h-2v2zm8-8h2v-2h-2v2zm0 8c1.1 0 2-.9 2-2h-2v2zm0-12h2V7h-2v2zm0 8h2v-2h-2v2zm-4 4h2v-2h-2v2zm0-16h2V3h-2v2zM7 17h10V7H7v10zm2-8h6v6H9V9z',
} as const;

const ACTIVITIES = [
  { activity: 'entry', text: 'Entry' },
  { activity: 'do', text: 'Do' },
  { activity: 'exit', text: 'Exit' },
] as const;

/** The ends of a transition; no transition leaves an end or leads into a start. */
const ENDS = [
  { end: 'from', text: 'From', never: 'final' },
  { end: 'to', text: 'To', never: 'initial' },
] as const;

const EVENTS = [
  { part: 'trigger', text: 'Trigger' },
  { part: 'guard', text: 'Guard' },
  { part: 'action', text: 'Action' },
] as const;

/** A state to choose. */
interface Option {
  readonly id: string;
  readonly text: string;
  /** What is stored although it is not allowed: shown, but not to be chosen. */
  readonly refused?: boolean;
}

/** A text as a field of one line holds it. */
const oneLine = (text: string): string => text.replace(/[\r\n]/g, '');

type Shown =
  | { readonly type: 'diagram'; readonly name: string }
  | { readonly type: 'state'; readonly element: State }
  | { readonly type: 'transition'; readonly element: Transition }
  | { readonly type: 'several'; readonly count: number };

/**
 * The fields of the selected state or transition, of several states their color and parent, and else
 * the name of the diagram.
 */
@Component({
  selector: 'cx-state-inspector',
  imports: [ColorSwatches, InspectorFrame, InspectorSection, NestingSection, SeveralColorSection],
  templateUrl: './state-inspector.html',
  styles: `
    /* Read by screen readers, not seen. */
    cx-state-inspector .announcement {
      position: absolute;
      width: 1px;
      height: 1px;
      margin: -1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
  `,
  // The styles reach the frame.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StateInspector {
  private readonly store = inject<DocumentStore<StateDiagram>>(DocumentStore);
  private readonly selection = inject(Selection);

  protected readonly icons = ICONS;
  protected readonly types = TYPE_TEXTS;
  protected readonly stateName = stateName;
  protected readonly activities = ACTIVITIES;
  protected readonly ends = ENDS;
  protected readonly events = EVENTS;
  /** What the field of the line holds. */
  protected lineOf(transition: Transition): string {
    return transitionText(transition) || emptyLine(this.store.model(), transition);
  }

  /** A field that holds the empty guard is typed into between its brackets. */
  protected atGuard(field: HTMLInputElement): void {
    if (field.value === '[]') field.setSelectionRange(1, 1);
  }

  /** The pseudostates the selected one can be, those refused shown but not to be chosen. */
  protected readonly typeOptions = computed(() => {
    const shown = this.shown();
    if (shown.type !== 'state' || shown.element.type === 'state') return [];
    const allowed = new Set(allowedStateTypes(this.store.model(), shown.element.id));
    return STATE_TYPES.filter((type) => type !== 'state').map((type) => ({
      type,
      refused: !allowed.has(type),
    }));
  });

  protected setType(id: string, type: string): void {
    this.setState(id, { type: type as StateType });
  }

  protected readonly shown = computed<Shown>(() => {
    const { name, states, transitions } = this.store.model();
    const found = this.selection.ids().flatMap((id): Shown[] => {
      const state = states.find((s) => s.id === id);
      if (state) return [{ type: 'state', element: state }];
      const transition = transitions.find((t) => t.id === id);
      return transition ? [{ type: 'transition', element: transition }] : [];
    });
    if (found.length > 1) return { type: 'several', count: found.length };
    return found[0] ?? { type: 'diagram', name };
  });

  /** What is shown, as a list: another element gets fields of its own. */
  protected readonly key = computed(() => {
    const shown = this.shown();
    return [shown.type === 'diagram' || shown.type === 'several' ? shown.type : shown.element.id];
  });

  private readonly spoken = announcer();
  protected readonly announcement = this.spoken.announcement;

  /** Where the selected states can be put, as without a pointer on the canvas. */
  protected readonly nesting = computed(() =>
    parentChoiceOf(STATE_NESTING, this.store.model(), this.selection.ids()),
  );

  protected move(to: string): void {
    const ids = this.selection.ids();
    let message: string | undefined;
    this.store.apply((model) => {
      const result = chosenParent(STATE_NESTING, model, ids, to);
      message = result.message;
      return result.diagram;
    });
    if (message && !this.store.locked()) this.spoken.announce(message);
  }

  /** How each state is called in the lists; with what it lies in when the name is not enough. */
  private readonly titles = computed<ReadonlyMap<string, string>>(() => {
    const { states } = this.store.model();
    const byId = new Map(states.map((s) => [s.id, s]));
    const count = new Map<string, number>();
    for (const s of states) count.set(stateName(s), (count.get(stateName(s)) ?? 0) + 1);
    return new Map(
      states.map((s) => {
        const name = stateName(s);
        const holder = s.parent === undefined ? undefined : byId.get(s.parent);
        return [s.id, count.get(name)! > 1 && holder ? `${name} (in ${stateName(holder)})` : name];
      }),
    );
  });

  /** The parents to choose from for the selected state. */
  protected readonly parents = computed<readonly Option[]>(() => {
    const shown = this.shown();
    if (shown.type !== 'state') return [];
    const { id, parent } = shown.element;
    return this.options(allowedStateParents(this.store.model(), id), parent);
  });

  /** The states each end of the selected transition can be at. */
  protected readonly endStates = computed<Readonly<Record<'from' | 'to', readonly Option[]>>>(
    () => {
      const shown = this.shown();
      if (shown.type !== 'transition') return { from: [], to: [] };
      const { states } = this.store.model();
      const at = ({ end, never }: (typeof ENDS)[number]) =>
        this.options(
          states.filter((s) => s.type !== never),
          shown.element[end],
        );
      return { from: at(ENDS[0]), to: at(ENDS[1]) };
    },
  );

  /** Why the line of the transition could not be read; gone when another line is shown. */
  protected readonly error = linkedSignal<string, string | undefined>({
    source: () => {
      const shown = this.shown();
      return shown.type === 'transition'
        ? JSON.stringify([shown.element.id, transitionText(shown.element)])
        : '';
    },
    computation: () => undefined,
  });

  protected nameOf(id: string): string {
    return this.titles().get(id) ?? id;
  }

  private options(allowed: readonly State[], chosen: string | undefined): readonly Option[] {
    const options: Option[] = allowed.map(({ id }) => ({ id, text: this.nameOf(id) }));
    return chosen === undefined || options.some(({ id }) => id === chosen)
      ? options
      : [...options, { id: chosen, text: this.nameOf(chosen), refused: true }];
  }

  /** The selected states: what a change for several of them applies to. */
  private readonly selected = computed(() => {
    const ids = new Set(this.selection.ids());
    return this.store.model().states.filter(({ id }) => ids.has(id));
  });

  /** The color of several selected states. */
  protected readonly severalColor = computed(() =>
    commonValue(this.selected(), ({ color }) => color),
  );

  /** Colors all of them, as one undo step. */
  protected setColors(color: NodeColor | undefined): void {
    const ids = this.selected().map(({ id }) => id);
    this.store.apply((model) => ids.reduce((next, id) => changeState(next, id, { color }), model));
  }

  protected remove(): void {
    const ids = this.selection.ids();
    this.store.apply((model) => removeElements(model, ids));
    this.selection.clear();
  }

  protected close(): void {
    this.selection.clear();
  }

  // A field of one line drops the line breaks of its text. Saving with the keyboard commits also a
  // field nobody typed in, which must not change the model.

  /** A field that was emptied although it is needed gets its value back. */
  protected setName(id: string, field: HTMLInputElement): void {
    const name = () => this.store.model().states.find((s) => s.id === id)?.name ?? '';
    if (field.value === oneLine(name())) return;
    this.store.apply((model) => renameState(model, id, field.value));
    field.value = oneLine(name());
  }

  protected setState(id: string, changes: StateChanges): void {
    this.store.apply((model) => changeState(model, id, changes));
  }

  protected setActivity(
    id: string,
    activity: (typeof ACTIVITIES)[number]['activity'],
    value: string,
  ): void {
    this.setState(id, { [activity]: value.trim() });
  }

  protected setTransition(id: string, changes: TransitionChanges): void {
    this.store.apply((model) => changeTransition(model, id, changes));
  }

  protected setEnd(id: string, end: (typeof ENDS)[number]['end'], stateId: string): void {
    this.setTransition(id, { [end]: stateId });
  }

  protected setPart(t: Transition, part: (typeof EVENTS)[number]['part'], value: string): void {
    if (value === oneLine(t[part] ?? '')) return;
    this.setTransition(t.id, { [part]: value.trim() });
  }

  /** Sets all three parts from the line; a line that cannot be read stays and shows why. */
  protected setLine(t: Transition, field: HTMLInputElement): void {
    if (field.value === oneLine(this.lineOf(t))) return;
    const read = parseTransitionLine(field.value);
    if ('error' in read) {
      this.error.set(read.error);
      return;
    }
    this.setTransition(t.id, read.parts);
    this.error.set(undefined);
    const next = this.store.model().transitions.find(({ id }) => id === t.id);
    field.value = next ? oneLine(this.lineOf(next)) : '';
  }
}
