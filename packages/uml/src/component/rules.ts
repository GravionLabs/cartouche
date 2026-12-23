// What may lie in what, and what a relation may connect; the findings and the edits share it.

import type { ComponentElementType, ComponentRelationKind } from './model';

/** A package lies only in a package; a component in a package or a component. */
export const mayLieIn = (type: ComponentElementType, parent: ComponentElementType): boolean =>
  parent === 'package' || (parent === 'component' && type !== 'package');

/** `provides` and `requires` lead from a component to an interface; `depends-on` avoids interfaces. */
export const fitsRelationEnd = (
  kind: ComponentRelationKind,
  end: 'from' | 'to',
  type: ComponentElementType,
): boolean =>
  kind === 'depends-on'
    ? type !== 'interface'
    : type === (end === 'from' ? 'component' : 'interface');
