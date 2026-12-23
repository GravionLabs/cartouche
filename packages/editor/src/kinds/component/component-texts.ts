import type {
  ComponentElement,
  ComponentElementType,
  ComponentRelationKind,
} from '@gravionlabs/cartouche-uml';

/** What an element of each type is called. */
export const TYPE_TEXTS: Readonly<Record<ComponentElementType, string>> = {
  component: 'Component',
  package: 'Package',
  interface: 'Interface',
};

export const RELATION_TEXTS: Readonly<Record<ComponentRelationKind, string>> = {
  provides: 'Provides',
  requires: 'Requires',
  'depends-on': 'Dependency',
};

/** A name on one line. */
export const elementName = ({ name }: ComponentElement): string => name.replace(/\s*\n\s*/g, ' ');
