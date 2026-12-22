import type { Size } from '@gravionlabs/cartouche-format';
import type { Attribute, Class, Method } from './model';

// A fixed estimate instead of measuring: editor, SVG and command line have to agree, and only one of
// them has a DOM. In pixels.
const CHARACTER = 8;
const LINE = 18;
const PADDING_X = 12;
const PADDING_Y = 8;
const MIN_WIDTH = 160;

export const attributeText = ({ visibility, name, type }: Attribute): string =>
  `${visibility} ${name}${type ? `: ${type}` : ''}`;

export const methodText = ({ visibility, name, params, returns }: Method): string =>
  `${visibility} ${name}(${params})${returns ? `: ${returns}` : ''}`;

/** The room a text of one or more lines takes. Characters are counted as code points. */
export function textSize(text: string): Size {
  const lines = text.split('\n');
  return {
    width: Math.max(...lines.map((line) => Array.from(line).length)) * CHARACTER,
    height: lines.length * LINE,
  };
}

export interface Compartment {
  readonly part: 'head' | 'attributes' | 'methods' | 'notes';
  readonly texts: readonly string[];
}

/** The measures of the card of a class that its size is made of, for whoever draws it. */
export const CARD = { line: LINE, paddingX: PADDING_X, paddingY: PADDING_Y } as const;

/**
 * The parts of the box of a class from top to bottom: a head with stereotype and name, then one
 * compartment each for attributes, methods and notes; an empty compartment is left out.
 */
export function classCompartments(c: Class): readonly Compartment[] {
  const compartments: Compartment[] = [
    { part: 'head', texts: [...(c.stereotype ? [`«${c.stereotype}»`] : []), c.name] },
    { part: 'attributes', texts: c.attributes.map(attributeText) },
    { part: 'methods', texts: c.methods.map(methodText) },
    { part: 'notes', texts: c.notes ?? [] },
  ];
  return compartments.filter(({ texts }) => texts.length > 0);
}

/** The size of the box of a class. */
export function classSize(c: Class): Size {
  const sizes = classCompartments(c).map(({ texts }) => textSize(texts.join('\n')));
  return {
    width: Math.max(MIN_WIDTH, ...sizes.map(({ width }) => width + 2 * PADDING_X)),
    height: sizes.reduce((sum, { height }) => sum + height + 2 * PADDING_Y, 0),
  };
}
