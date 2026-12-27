import type { C4Element, C4ElementType, C4Shape } from '@gravionlabs/cartouche-c4';

/** What an element of each type is called. */
export const TYPE_TEXTS: Readonly<Record<C4ElementType, string>> = {
  person: 'Person',
  system: 'System',
  container: 'Container',
  boundary: 'Boundary',
};

/** What a container of each shape is called. */
export const SHAPE_TEXTS: Readonly<Record<C4Shape, string>> = {
  application: 'Application',
  database: 'Database',
  queue: 'Queue',
};

/** A name on one line. */
export const elementName = ({ name }: C4Element): string => name.replace(/\s*\n\s*/g, ' ');
