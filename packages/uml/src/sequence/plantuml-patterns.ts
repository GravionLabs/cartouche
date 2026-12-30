// The patterns of the reader of PlantUML sequence diagrams.

import { FRAGMENT_KINDS, PARTICIPANT_KINDS } from './model';

// All patterns are sticky and cannot backtrack: each character fits one branch only.
export const NAME = /(?:[\p{L}\p{M}\p{N}_]|\.(?=[\p{L}\p{N}_]))+/uy;
export const QUOTED = /"([^"]*)"/y;
export const WORD = /[a-z]+(?![\p{L}\p{N}_])/uy;
export const SIDE = /(over|left|right)(?![\p{L}\p{N}_])/uy;
export const OF = /of(?![\p{L}\p{N}_])/uy;
/** What stands for the outside of the diagram at an end of a message. */
export const OUTSIDE_LEFT = /[[?]/y;
export const OUTSIDE_RIGHT = /[\]?]/y;
/** What a message does to the lifelines of its ends. */
export const LIFELINE = /--\+\+|\+\+--|\+\+|--|\*\*|!!/y;
export const COLOR = /#[^\s:;"<[]+/y;
export const STEREOTYPE = /<<(?:[^>]|>(?!>))*>>/y;
export const ORDER = /order[ \t]+(-?\d+)/y;
export const URL = /\[\[[^[\]]*\]\]/y;
export const LINKS = /\[\[([^[\]]*)\]\]/g;
export const ANCHOR = /\{[\p{L}\p{N}_]+\}/uy;
/** `{a} <-> {b} : text`, the time between two anchors, after its first anchor. */
export const DURATION = /<->[ \t]*\{[\p{L}\p{N}_]+\}/uy;
export const SPACING = /^\|\|(?:\||\d+\|\|)$/;
export const END_NOTE = /^end ?[hr]?note$/;
export const END_REF = /^end ?ref$/;
/** `group Title [label]`. */
export const BRACKETS = /^([^[\]]*)\[([^[\]]*)\]$/;
export const GROUP_WORD = /^([a-z]+)(?:\s+|$)/i;

export const COLLECTIONS = ['collections', 'queue'];
export const DECLARATIONS: readonly string[] = [...PARTICIPANT_KINDS, ...COLLECTIONS];
export const ENDS: readonly string[] = [...FRAGMENT_KINDS, 'group'];
