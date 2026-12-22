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

/**
 * The size of the box of a class: a head with stereotype and name, then one compartment each for
 * attributes, methods and notes; an empty compartment is left out.
 */
export function classSize(c: Class): Size {
  const compartments = [
    [...(c.stereotype ? [`«${c.stereotype}»`] : []), c.name],
    c.attributes.map(attributeText),
    c.methods.map(methodText),
    c.notes ?? [],
  ]
    .filter((texts) => texts.length > 0)
    .map((texts) => textSize(texts.join('\n')));
  return {
    width: Math.max(MIN_WIDTH, ...compartments.map(({ width }) => width + 2 * PADDING_X)),
    height: compartments.reduce((sum, { height }) => sum + height + 2 * PADDING_Y, 0),
  };
}
