import type {
  UseCaseElement,
  UseCaseElementType,
  UseCaseRelationKind,
} from '@gravionlabs/cartouche-uml';

/** What an element of each type is called. */
export const TYPE_TEXTS: Readonly<Record<UseCaseElementType, string>> = {
  actor: 'Actor',
  'use-case': 'Use case',
  system: 'System',
};

export const RELATION_TEXTS: Readonly<Record<UseCaseRelationKind, string>> = {
  association: 'Association',
  include: 'Include',
  extend: 'Extend',
  generalization: 'Generalization',
};

/** A name on one line. */
export const elementName = ({ name }: UseCaseElement): string => name.replace(/\s*\n\s*/g, ' ');
