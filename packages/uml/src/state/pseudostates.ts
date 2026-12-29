// What a pseudostate is, asked by validation, size, drawing and the exporters: every type but
// `state`. Each has one entry here.

import type { Size } from '@gravionlabs/cartouche-format';
import type { State, StateType } from './model';

export type PseudostateType = Exclude<StateType, 'state'>;

export interface Pseudostate {
  /** How the SVG draws it: a filled dot, a dot in a ring or a diamond. */
  readonly shape: 'dot' | 'ring' | 'diamond';
  readonly size: Size;
  /** What it is, in a message or a comment. */
  readonly noun: string;
  /** The noun with its article, in a sentence. */
  readonly called: string;
  /** The stereotype of PlantUML. */
  readonly plantUml: string;
  /** The stereotype of Mermaid; without one it is `[*]` there. */
  readonly mermaid?: string;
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
    mermaid: '<<choice>>',
  },
};

/** `undefined` for a state of the type `state`, which is none. */
export const pseudostateOf = ({ type }: Pick<State, 'type'>): Pseudostate | undefined =>
  type === 'state' ? undefined : PSEUDOSTATES[type];
