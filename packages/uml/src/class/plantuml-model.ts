// What the reader of PlantUML class diagrams collects from the statements, and the diagram of it.

import type { Direction } from '@gravionlabs/cartouche-format';
import { ids } from '@gravionlabs/cartouche-drawing/mermaid-source';
import {
  type Attribute,
  CLASS_DIAGRAM_KIND,
  CLASS_DIAGRAM_VERSION,
  type ClassDiagram,
  ENUMERATION_STEREOTYPES,
  type Method,
  type Navigability,
  type RelationKind,
} from './model';

export interface Namespace {
  /** The keys of the packages around it and its own, joined with dots. */
  readonly key: string;
  name: string;
  readonly parent?: Namespace;
  readonly depth: number;
}

export interface Draft {
  /** What ids are made of. */
  readonly key: string;
  name: string;
  package?: Namespace;
  /** It has a statement of its own, not only a mention. */
  declared: boolean;
  keyword?: string;
  stereotype?: string;
  abstract?: boolean;
  readonly attributes: Attribute[];
  readonly methods: Method[];
  readonly notes: string[];
  /** The members that are only a name: the values of an enumeration. */
  readonly bare: Set<Attribute>;
}

export interface Link {
  readonly kind: RelationKind;
  readonly navigable?: Navigability;
  readonly from: Draft;
  readonly to: Draft;
  readonly label: string;
  readonly multiplicity: { readonly from: string; readonly to: string };
}

export function classDiagramOf({
  name,
  direction,
  namespaces,
  drafts,
  links,
}: {
  readonly name: string;
  readonly direction: Direction | undefined;
  /** A package stands after the one it lies in. */
  readonly namespaces: Iterable<Namespace>;
  readonly drafts: readonly Draft[];
  readonly links: readonly Link[];
}): ClassDiagram {
  const id = ids();
  const packageIds = new Map<Namespace, string>();
  const packages = [...namespaces].map((namespace) => {
    const result = {
      id: id(namespace.key),
      name: namespace.name,
      ...(namespace.parent && { parent: packageIds.get(namespace.parent)! }),
    };
    packageIds.set(namespace, result.id);
    return result;
  });
  const classIds = new Map<Draft, string>();
  const classes = drafts.map((draft) => {
    const own = id(draft.key);
    classIds.set(draft, own);
    const stereotype = draft.stereotype ?? draft.keyword;
    const enumeration =
      draft.keyword === 'enumeration' ||
      ENUMERATION_STEREOTYPES.includes(stereotype?.toLowerCase() ?? '');
    const isValue = (attribute: Attribute) => enumeration && draft.bare.has(attribute);
    const values = draft.attributes.filter(isValue).map(({ name }) => name);
    return {
      id: own,
      name: draft.name,
      ...(draft.package && { package: packageIds.get(draft.package)! }),
      ...(stereotype !== undefined && { stereotype }),
      ...(draft.abstract && { abstract: true }),
      ...(values.length > 0 && { values }),
      attributes: draft.attributes.filter((attribute) => !isValue(attribute)),
      methods: draft.methods,
      ...(draft.notes.length > 0 && { notes: draft.notes }),
    };
  });
  const relations = links.map(({ kind, from, to, navigable, label, multiplicity }) => {
    const ends = {
      ...(multiplicity.from && { from: multiplicity.from }),
      ...(multiplicity.to && { to: multiplicity.to }),
    };
    return {
      id: id(`${classIds.get(from)!}-${classIds.get(to)!}`),
      kind,
      from: classIds.get(from)!,
      to: classIds.get(to)!,
      ...(navigable && { navigable }),
      ...(label && { label }),
      ...(Object.keys(ends).length > 0 && { multiplicity: ends }),
    };
  });
  return {
    kind: CLASS_DIAGRAM_KIND,
    version: CLASS_DIAGRAM_VERSION,
    name,
    ...(direction && { direction }),
    packages,
    classes,
    relations,
  };
}
