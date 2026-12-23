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

/** What the kinds between a component and an interface mean, for the choice. */
export const RELATION_MEANINGS: Readonly<Record<ComponentRelationKind, string>> = {
  provides: 'the component implements the interface',
  requires: 'the component uses the interface',
  'depends-on': 'needs the other',
};

/** A name on one line. */
export const elementName = ({ name }: ComponentElement): string => name.replace(/\s*\n\s*/g, ' ');
