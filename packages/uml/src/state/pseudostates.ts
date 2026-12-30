// What a pseudostate is, asked by validation, size, drawing and the exporters: every type but
// `state`. Each has one entry here.

import type { Size } from '@gravionlabs/cartouche-format';
import type { State, StateType } from './model';

export type PseudostateType = Exclude<StateType, 'state'>;

export interface Pseudostate {
  /** How the SVG draws it: a filled dot, a dot in a ring, a diamond, a bar or a circle with an H. */
  readonly shape: 'dot' | 'ring' | 'diamond' | 'bar' | 'history';
  /** A bar has none of its own: it follows from the direction and the ways, see `barSize`. */
  readonly size?: Size;
  /** What it is, in a message or a comment. */
  readonly noun: string;
  /** The noun with its article, in a sentence. */
  readonly called: string;
  /**
   * The stereotype of PlantUML. A history has none: it is `[H]` of the state it lies in, written
   * only where a transition starts or ends at it.
   */
  readonly plantUml?: string;
  /**
   * The stereotype of Mermaid, or for what Mermaid has no form of the name of the state written
   * instead. Without it the pseudostate is `[*]` there.
   */
  readonly mermaid?: { readonly stereotype: string } | { readonly standIn: string };
}

const PSEUDOSTATES: Readonly<Record<PseudostateType, Pseudostate>> = {
  initial: {
    shape: 'dot',
    size: { width: 20, height: 20 },
    noun: 'initial state',
    called: 'the initial state',
    plantUml: '<<start>>',
  },
  final: {
    shape: 'ring',
    size: { width: 24, height: 24 },
    noun: 'final state',
    called: 'a final state',
    plantUml: '<<end>>',
  },
  choice: {
    shape: 'diamond',
    size: { width: 32, height: 32 },
    noun: 'choice',
    called: 'a choice',
    plantUml: '<<choice>>',
    mermaid: { stereotype: '<<choice>>' },
  },
  fork: {
    shape: 'bar',
    noun: 'fork',
    called: 'a fork',
    plantUml: '<<fork>>',
    mermaid: { stereotype: '<<fork>>' },
  },
  join: {
    shape: 'bar',
    noun: 'join',
    called: 'a join',
    plantUml: '<<join>>',
    mermaid: { stereotype: '<<join>>' },
  },
  history: {
    shape: 'history',
    size: { width: 24, height: 24 },
    noun: 'history',
    called: 'a history',
    mermaid: { standIn: 'H' },
  },
};

/** `undefined` for a state of the type `state`, which is none. */
export const pseudostateOf = ({ type }: Pick<State, 'type'>): Pseudostate | undefined =>
  type === 'state' ? undefined : PSEUDOSTATES[type];

export const isBar = (state: Pick<State, 'type'>): boolean => pseudostateOf(state)?.shape === 'bar';
