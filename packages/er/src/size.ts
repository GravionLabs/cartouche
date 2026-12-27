import { textSize } from '@gravionlabs/cartouche-drawing';
import type { Size } from '@gravionlabs/cartouche-format';
import type { Attribute, Entity } from './model';

// The room an entity takes, from the fixed estimate of `textSize`. In pixels.
const PADDING_X = 12;
const PADDING_Y = 8;
const MIN_WIDTH = 160;
/** Between the marks, the name and the type of a row. */
const GAP = 12;

/** The measures of the card of an entity that its size is made of, for whoever draws it. */
export const ENTITY_CARD = {
  line: textSize('x').height,
  paddingX: PADDING_X,
  paddingY: PADDING_Y,
  gap: GAP,
} as const;

/** A text of a card stays on its line. */
export const oneLine = (value: string): string => value.replace(/\s+/g, ' ');

/** One attribute as its row shows it. */
export interface AttributeRow {
  /** `PK`, `FK` and `U`, those that hold; empty without any. */
  readonly marks: string;
  /** With `?` behind it when the attribute is optional. */
  readonly name: string;
  readonly type: string;
}

export function attributeRow(a: Attribute): AttributeRow {
  return {
    marks: [a.key && 'PK', a.foreign && 'FK', a.unique && 'U'].filter(Boolean).join(' '),
    name: `${oneLine(a.name)}${a.optional ? '?' : ''}`,
    type: oneLine(a.type),
  };
}

/** The attributes of the key, and the others; an empty part is left out. */
export function attributeParts({ attributes }: Entity): readonly (readonly Attribute[])[] {
  return [attributes.filter((a) => a.key), attributes.filter((a) => !a.key)].filter(
    (part) => part.length > 0,
  );
}

/** The rows of {@link attributeParts}. */
export function entityCompartments(entity: Entity): readonly (readonly AttributeRow[])[] {
  return attributeParts(entity).map((part) => part.map(attributeRow));
}

const widthOf = (value: string): number => textSize(value).width;

/** The width of the column of marks, with the room after it; nothing without any mark. */
export function marksWidth(entity: Entity): number {
  const widest = entity.attributes.reduce((w, a) => Math.max(w, widthOf(attributeRow(a).marks)), 0);
  return widest > 0 ? widest + GAP : 0;
}

/** The size of the card of an entity. */
export function entitySize(entity: Entity): Size {
  const marks = marksWidth(entity);
  const compartments = entityCompartments(entity);
  // Not `Math.max(...rows)`: an entity can have more attributes than a call takes arguments.
  let width = Math.max(MIN_WIDTH, widthOf(oneLine(entity.name)) + 2 * PADDING_X);
  for (const rows of compartments) {
    for (const { name, type } of rows) {
      const typed = type ? GAP + widthOf(type) : 0;
      width = Math.max(width, marks + widthOf(name) + typed + 2 * PADDING_X);
    }
  }
  const rows = [1, ...compartments.map(({ length }) => length)];
  return {
    width,
    height: rows.reduce((sum, n) => sum + n * ENTITY_CARD.line + 2 * PADDING_Y, 0),
  };
}
