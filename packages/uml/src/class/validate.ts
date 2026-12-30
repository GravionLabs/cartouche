import {
  type AnnotationFindingCode,
  annotationFindings,
  type DocumentPath,
  type Finding,
  parentCyclesOf,
  type Severity,
} from '@gravionlabs/cartouche-format';
import { classDiagramAnnotations } from './annotations';
import { type ClassDiagram, ENUMERATION_STEREOTYPES, type Relation } from './model';

/** The severity of each code; docs/guide/lint-rules.md lists them. */
export const CLASS_FINDING_SEVERITY = {
  'unknown-class': 'error',
  'unknown-package': 'error',
  'unknown-parent': 'error',
  'parent-cycle': 'error',
  'inheritance-cycle': 'error',
  'duplicate-class-name': 'warning',
  'realization-of-non-interface': 'warning',
  'empty-package': 'info',
  'duplicate-value': 'warning',
  'values-without-enumeration': 'warning',
  'navigable-without-association': 'warning',
  'duplicate-relation': 'warning',
} as const satisfies Record<string, Severity>;

export type ClassFindingCode = keyof typeof CLASS_FINDING_SEVERITY;

export interface ClassFinding extends Finding<ClassFindingCode | AnnotationFindingCode> {
  /** The id of the relation, class, package, note or frame the finding is about. */
  readonly elementId: string;
  /** The value in the document the finding is about. */
  readonly path: DocumentPath;
}

/**
 * The mistakes of a class diagram that can be read; docs/specs/class-diagram-format.md lists the
 * rules. Relations come first, then classes, then packages, then notes and frames.
 */
export function validateClassDiagram(diagram: ClassDiagram): readonly ClassFinding[] {
  const classes = new Map(diagram.classes.map((c) => [c.id, c]));
  const packages = new Map(diagram.packages.map((p) => [p.id, p]));
  const findings: ClassFinding[] = [];

  /** The kinds, ends and labels of the relations seen so far. */
  const between = new Set<string>();
  diagram.relations.forEach((relation, i) => {
    for (const end of ['from', 'to'] as const) {
      const id = relation[end];
      if (classes.has(id)) continue;
      findings.push({
        severity: CLASS_FINDING_SEVERITY['unknown-class'],
        code: 'unknown-class',
        message: `The relation "${relation.id}" refers to the unknown class "${id}" in "${end}"`,
        elementId: relation.id,
        path: ['relations', i, end],
      });
    }
    // An association has no direction, so its ends count in either order.
    const ends =
      relation.kind === 'association' && relation.to < relation.from
        ? [relation.to, relation.from]
        : [relation.from, relation.to];
    const key = JSON.stringify([relation.kind, ...ends, relation.label ?? null]);
    if (between.has(key)) {
      findings.push({
        severity: CLASS_FINDING_SEVERITY['duplicate-relation'],
        code: 'duplicate-relation',
        message: `The relation "${relation.id}" has the same kind, ends and label as another one`,
        elementId: relation.id,
        path: ['relations', i],
      });
    }
    between.add(key);
    if (relation.navigable && relation.kind !== 'association') {
      findings.push({
        severity: CLASS_FINDING_SEVERITY['navigable-without-association'],
        code: 'navigable-without-association',
        message: `The relation "${relation.id}" has "navigable", which only an association shows`,
        elementId: relation.id,
        path: ['relations', i, 'navigable'],
      });
    }
    const target = classes.get(relation.to);
    if (relation.kind === 'realization' && target && target.stereotype !== 'interface') {
      findings.push({
        severity: CLASS_FINDING_SEVERITY['realization-of-non-interface'],
        code: 'realization-of-non-interface',
        message: `The relation "${relation.id}" realizes "${target.name}", which does not have the stereotype "interface"`,
        elementId: relation.id,
        path: ['relations', i],
      });
    }
  });

  findings.push(...inheritanceCycles(diagram));
  findings.push(...valueProblems(diagram));

  /** The class names seen so far, by package id. */
  const names = new Map<string, Set<string>>();
  diagram.classes.forEach((c, i) => {
    if (c.package === undefined) return;
    const pkg = packages.get(c.package);
    if (!pkg) {
      findings.push({
        severity: CLASS_FINDING_SEVERITY['unknown-package'],
        code: 'unknown-package',
        message: `The class "${c.name}" is in the unknown package "${c.package}"`,
        elementId: c.id,
        path: ['classes', i, 'package'],
      });
      return;
    }
    const seen = names.get(pkg.id) ?? new Set<string>();
    names.set(pkg.id, seen);
    if (seen.has(c.name)) {
      findings.push({
        severity: CLASS_FINDING_SEVERITY['duplicate-class-name'],
        code: 'duplicate-class-name',
        message: `The package "${pkg.name}" has more than one class named "${c.name}"`,
        elementId: c.id,
        path: ['classes', i, 'name'],
      });
    }
    seen.add(c.name);
  });

  const parents = new Set(diagram.packages.map(({ parent }) => parent));
  const cycles = parentCyclesOf(diagram.packages);
  diagram.packages.forEach((pkg, i) => {
    if (pkg.parent !== undefined && !packages.has(pkg.parent)) {
      findings.push({
        severity: CLASS_FINDING_SEVERITY['unknown-parent'],
        code: 'unknown-parent',
        message: `The package "${pkg.name}" lies in the unknown package "${pkg.parent}"`,
        elementId: pkg.id,
        path: ['packages', i, 'parent'],
      });
    }
    const cycle = cycles.get(pkg.id);
    if (cycle) {
      findings.push({
        severity: CLASS_FINDING_SEVERITY['parent-cycle'],
        code: 'parent-cycle',
        message: `Packages lie in each other in a circle: ${cycle.join(' → ')}`,
        elementId: pkg.id,
        path: ['packages', i, 'parent'],
      });
    }
    if (names.has(pkg.id) || parents.has(pkg.id)) return;
    findings.push({
      severity: CLASS_FINDING_SEVERITY['empty-package'],
      code: 'empty-package',
      message: `The package "${pkg.name}" has no classes`,
      elementId: pkg.id,
      path: ['packages', i],
    });
  });

  findings.push(...annotationFindings(diagram, classDiagramAnnotations.targets(diagram)));
  return findings;
}

/** Values that appear twice in their class, and values on a class that is no enumeration. */
function valueProblems({ classes }: ClassDiagram): ClassFinding[] {
  return classes.flatMap((c, i): ClassFinding[] => {
    if (!c.values?.length) return [];
    const findings: ClassFinding[] = [];
    if (!ENUMERATION_STEREOTYPES.includes(c.stereotype ?? '')) {
      findings.push({
        severity: CLASS_FINDING_SEVERITY['values-without-enumeration'],
        code: 'values-without-enumeration',
        message: `The class "${c.name}" has values but not the stereotype "enumeration" or "enum"`,
        elementId: c.id,
        path: ['classes', i, 'values'],
      });
    }
    const seen = new Set<string>();
    c.values.forEach((value, j) => {
      if (seen.has(value)) {
        findings.push({
          severity: CLASS_FINDING_SEVERITY['duplicate-value'],
          code: 'duplicate-value',
          message: `The class "${c.name}" has the value "${value}" more than once`,
          elementId: c.id,
          path: ['classes', i, 'values', j],
        });
      }
      seen.add(value);
    });
    return findings;
  });
}

/**
 * One error for each group of classes that inherit from each other, at the first relation of the
 * group in the document; its message shows the shortest cycle through that relation.
 */
function inheritanceCycles({ classes, relations }: ClassDiagram): ClassFinding[] {
  const names = new Map(classes.map((c) => [c.id, c.name]));
  const parents = new Map<string, string[]>();
  const inheritance: [Relation, number][] = [];
  relations.forEach((relation, i) => {
    const { kind, from, to } = relation;
    if (kind !== 'inheritance' || !names.has(from) || !names.has(to)) return;
    inheritance.push([relation, i]);
    const known = parents.get(from);
    if (known) known.push(to);
    else parents.set(from, [to]);
  });

  /** The shortest way up from `start` to `goal`, both included. */
  const way = (start: string, goal: string): string[] | undefined => {
    const before = new Map<string, string | undefined>([[start, undefined]]);
    // A map is iterated including what is added during the loop, in the order of adding.
    for (const id of before.keys()) {
      if (id === goal) {
        const result: string[] = [];
        for (let at: string | undefined = id; at !== undefined; at = before.get(at)) {
          result.unshift(at);
        }
        return result;
      }
      for (const parent of parents.get(id) ?? []) {
        if (!before.has(parent)) before.set(parent, id);
      }
    }
    return undefined;
  };

  const reported = new Set<string>();
  const findings: ClassFinding[] = [];
  for (const [relation, i] of inheritance) {
    const { id, from, to } = relation;
    if (reported.has(from)) continue;
    const back = way(to, from);
    if (!back) continue;
    for (const [other] of inheritance) {
      if (way(from, other.from) && way(other.from, from)) reported.add(other.from);
    }
    const cycle = [from, ...back].map((step) => names.get(step));
    findings.push({
      severity: CLASS_FINDING_SEVERITY['inheritance-cycle'],
      code: 'inheritance-cycle',
      message: `Inheritance forms a cycle: ${cycle.join(' → ')}`,
      elementId: id,
      path: ['relations', i],
    });
  }
  return findings;
}
