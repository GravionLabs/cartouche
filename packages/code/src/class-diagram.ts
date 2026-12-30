import {
  CLASS_DIAGRAM_KIND,
  CLASS_DIAGRAM_VERSION,
  type Class,
  type ClassDiagram,
  type Package,
} from '@gravionlabs/cartouche-uml';
import { type CodeModel, type CodeType, type CodeValue, qualifiedName, shownName } from './model';

/** Something that is not in the diagram, or not as the code says it. */
export interface CodeWarning {
  readonly path: string;
  /** Counted from 1. */
  readonly line: number;
  readonly message: string;
}

/** What was read from one file. */
export interface ReadFile {
  readonly path: string;
  readonly model: CodeModel;
}

/** More types than a diagram can show. */
export class TooManyTypesError extends Error {
  override readonly name = 'TooManyTypesError';
  constructor(
    readonly count: number,
    readonly limit: number,
  ) {
    super(
      `The files declare ${count} types, and a diagram takes at most ${limit}. Choose fewer files, or raise the limit.`,
    );
  }
}

export interface ClassDiagramOptions {
  /** The name of the diagram. */
  readonly name: string;
  readonly maxTypes: number;
}

/** A type with the parts joined so far, and the file of the first. */
interface Drawn {
  readonly path: string;
  readonly type: CodeType;
}

/**
 * The step from code to diagram that all languages share (ADR 0993): it joins the parts of a type,
 * and makes the packages and the ids. Which of two types stays depends on the order of `files`.
 *
 * @throws TooManyTypesError
 */
export function classDiagramOf(
  files: readonly ReadFile[],
  { name, maxTypes }: ClassDiagramOptions,
): { readonly diagram: ClassDiagram; readonly warnings: readonly CodeWarning[] } {
  const drawn = new Map<string, Drawn>();
  const warnings: CodeWarning[] = [];
  for (const { path, model } of files) {
    for (const type of [...model.types].sort((a, b) => a.offset - b.offset)) {
      const id = qualifiedName(type);
      const first = drawn.get(id);
      if (!first) {
        drawn.set(id, { path, type });
      } else if (isPartOf(type, first.type)) {
        drawn.set(id, { path: first.path, type: joinParts(first.type, type) });
      } else {
        const places = `${path}:${type.line} is no part of the one in ${first.path}:${first.type.line}`;
        const message = `A second type "${id}" is left out: ${places}`;
        warnings.push({ path, line: type.line, message });
      }
    }
  }
  if (drawn.size > maxTypes) throw new TooManyTypesError(drawn.size, maxTypes);

  const sorted = [...drawn].sort(([a], [b]) => compareText(a, b));
  const namespaces = new Set(sorted.flatMap(([, { type }]) => type.namespace ?? []));
  const diagram: ClassDiagram = {
    kind: CLASS_DIAGRAM_KIND,
    version: CLASS_DIAGRAM_VERSION,
    name,
    packages: [...namespaces]
      .sort(compareText)
      .map((namespace): Package => ({ id: packageId(namespace), name: namespace })),
    classes: sorted.map(([id, { type }]) => classOf(id, type)),
    relations: [],
  };
  return { diagram, warnings };
}

/** Sorts by code units: the same on every system, which `localeCompare` is not. */
export const compareText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

const packageId = (namespace: string): string => `namespace:${namespace}`;

const isPartOf = (type: CodeType, first: CodeType): boolean =>
  type.partial && first.partial && type.stereotype === first.stereotype;

const joinParts = (first: CodeType, part: CodeType): CodeType => ({
  ...first,
  abstract: first.abstract || part.abstract,
});

function classOf(id: string, type: CodeType): Class {
  const { namespace, stereotype, abstract } = type;
  const values = valueNames(type.values);
  return {
    id,
    name: shownName(type),
    ...(namespace !== undefined && { package: packageId(namespace) }),
    ...(stereotype !== undefined && { stereotype }),
    ...(abstract && { abstract }),
    ...(values.length > 0 && { values }),
    attributes: [],
    methods: [],
  };
}

/** Each name once: the branches of a condition can give the same value a different number. */
const valueNames = (values: readonly CodeValue[]): string[] => [
  ...new Set(values.map(({ name }) => name)),
];
