import { describe, expect, it } from 'vitest';
import { formatPath } from '@gravionlabs/cartouche-format';
import {
  type Class,
  type ClassDiagram,
  classDiagramKind,
  parseClassDiagram,
  type Relation,
  type RelationKind,
  validateClassDiagram,
} from '@gravionlabs/cartouche-uml';
import sample from '../../../../docs/examples/order-domain.uml.yaml?raw';

const cls = (id: string, more: Partial<Class> = {}): Class => ({
  id,
  name: id.toUpperCase(),
  attributes: [],
  methods: [],
  ...more,
});

const rel = (from: string, to: string, kind: RelationKind = 'association'): Relation => ({
  id: `${from}-${to}`,
  kind,
  from,
  to,
});

const diagram = (parts: Partial<ClassDiagram>): ClassDiagram => ({
  ...classDiagramKind.create('A'),
  ...parts,
});

/** What the tests compare: everything but the message. */
const found = (parts: Partial<ClassDiagram>) =>
  validateClassDiagram(diagram(parts)).map(({ severity, code, elementId, path }) => ({
    severity,
    code,
    elementId,
    path: formatPath(path),
  }));

const PACKAGES = [
  { id: 'p', name: 'P' },
  { id: 'q', name: 'Q' },
];

describe('validateClassDiagram', () => {
  it('finds nothing in the sample', () => {
    expect(validateClassDiagram(parseClassDiagram(sample))).toEqual([]);
  });

  it('reports each end of a relation that names no class', () => {
    expect(found({ classes: [cls('a')], relations: [rel('x', 'a'), rel('a', 'y')] })).toEqual([
      { severity: 'error', code: 'unknown-class', elementId: 'x-a', path: 'relations[0].from' },
      { severity: 'error', code: 'unknown-class', elementId: 'a-y', path: 'relations[1].to' },
    ]);
  });

  it('accepts relations between classes that exist', () => {
    expect(found({ classes: [cls('a'), cls('b')], relations: [rel('a', 'b')] })).toEqual([]);
  });

  it('reports a class in a package that does not exist', () => {
    expect(found({ classes: [cls('a', { package: 'x' })] })).toEqual([
      { severity: 'error', code: 'unknown-package', elementId: 'a', path: 'classes[0].package' },
    ]);
  });

  it('accepts a class with a package that exists or none', () => {
    expect(found({ packages: [PACKAGES[0]!], classes: [cls('a', { package: 'p' })] })).toEqual([]);
    expect(found({ classes: [cls('a')] })).toEqual([]);
  });

  it.each([
    ['a class that inherits from itself', ['a'], [['a', 'a']], 'A → A'],
    [
      'a ring of three',
      ['a', 'b', 'c'],
      [
        ['a', 'b'],
        ['b', 'c'],
        ['c', 'a'],
      ],
      'A → B → C → A',
    ],
    [
      'two rings that share a class, once',
      ['a', 'b', 'c'],
      [
        ['a', 'b'],
        ['b', 'a'],
        ['b', 'c'],
        ['c', 'b'],
      ],
      'A → B → A',
    ],
  ])('reports %s', (_, ids, pairs, cycle) => {
    const findings = validateClassDiagram(
      diagram({
        classes: ids.map((id) => cls(id)),
        relations: pairs.map(([from, to]) => rel(from!, to!, 'inheritance')),
      }),
    );
    expect(findings).toEqual([
      {
        severity: 'error',
        code: 'inheritance-cycle',
        message: `Inheritance forms a cycle: ${cycle}`,
        elementId: `${pairs[0]![0]}-${pairs[0]![1]}`,
        path: ['relations', 0],
      },
    ]);
  });

  it('reports separate cycles separately, not what only leads into one', () => {
    const relations = [
      rel('e', 'a', 'inheritance'),
      rel('a', 'b', 'inheritance'),
      rel('b', 'a', 'inheritance'),
      rel('c', 'd', 'inheritance'),
      rel('d', 'c', 'inheritance'),
    ];
    const classes = ['a', 'b', 'c', 'd', 'e'].map((id) => cls(id));
    expect(found({ classes, relations }).map(({ elementId }) => elementId)).toEqual(['a-b', 'c-d']);
  });

  it('accepts inheritance without a cycle, and cycles of other relations', () => {
    const classes = ['a', 'b', 'c', 'd'].map((id) => cls(id));
    const relations = [
      // A diamond.
      rel('a', 'b', 'inheritance'),
      rel('a', 'c', 'inheritance'),
      rel('b', 'd', 'inheritance'),
      rel('c', 'd', 'inheritance'),
      rel('d', 'a', 'dependency'),
    ];
    expect(found({ classes, relations })).toEqual([]);
  });

  it('reports a class name that a package has already', () => {
    const classes = [cls('a', { package: 'p', name: 'C' }), cls('b', { package: 'p', name: 'C' })];
    expect(found({ packages: [PACKAGES[0]!], classes })).toEqual([
      {
        severity: 'warning',
        code: 'duplicate-class-name',
        elementId: 'b',
        path: 'classes[1].name',
      },
    ]);
  });

  it('accepts the same name in different packages and outside of packages', () => {
    const classes = [
      cls('a', { package: 'p', name: 'C' }),
      cls('b', { package: 'q', name: 'C' }),
      cls('c', { name: 'C' }),
      cls('d', { name: 'C' }),
    ];
    expect(found({ packages: PACKAGES, classes })).toEqual([]);
  });

  it('reports a realization of a class that is no interface', () => {
    const classes = [cls('a'), cls('b', { stereotype: 'service' })];
    expect(found({ classes, relations: [rel('a', 'b', 'realization')] })).toEqual([
      {
        severity: 'warning',
        code: 'realization-of-non-interface',
        elementId: 'a-b',
        path: 'relations[0]',
      },
    ]);
  });

  it('accepts a realization of an interface', () => {
    const classes = [cls('a'), cls('b', { stereotype: 'interface' })];
    expect(found({ classes, relations: [rel('a', 'b', 'realization')] })).toEqual([]);
  });

  it('reports a package without classes', () => {
    expect(found({ packages: PACKAGES, classes: [cls('a', { package: 'p' })] })).toEqual([
      { severity: 'info', code: 'empty-package', elementId: 'q', path: 'packages[1]' },
    ]);
  });

  it('accepts packages with classes', () => {
    const classes = [cls('a', { package: 'p' }), cls('b', { package: 'q' })];
    expect(found({ packages: PACKAGES, classes })).toEqual([]);
  });

  it('is what the kind validates with', () => {
    const model = diagram({ packages: PACKAGES });
    expect(classDiagramKind.validate(model)).toEqual(validateClassDiagram(model));
    expect(classDiagramKind.validate(model)).toHaveLength(2);
  });
});

describe('duplicate relations', () => {
  const classes = [cls('a'), cls('b'), cls('c')];
  const labeled = (
    from: string,
    to: string,
    label: string,
    kind: RelationKind = 'association',
  ) => ({
    ...rel(from, to, kind),
    label,
  });

  it('warns of a relation with the kind, ends and label of an earlier one', () => {
    expect(
      found({
        classes,
        relations: [labeled('a', 'b', 'owns'), labeled('a', 'b', 'owns')],
      }),
    ).toEqual([
      { severity: 'warning', code: 'duplicate-relation', elementId: 'a-b', path: 'relations[1]' },
    ]);
  });

  it('accepts the same ends with another label, as a billing and a shipping address', () => {
    expect(
      found({
        classes,
        relations: [labeled('a', 'b', 'billing'), labeled('a', 'b', 'shipping')],
      }),
    ).toEqual([]);
  });

  it('accepts an unlabeled relation next to a labeled one', () => {
    expect(found({ classes, relations: [rel('a', 'b'), labeled('a', 'b', 'x')] })).toEqual([]);
  });

  it('accepts another kind between the same ends', () => {
    expect(
      found({
        classes,
        relations: [rel('a', 'b', 'association'), rel('a', 'b', 'dependency')],
      }),
    ).toEqual([]);
  });

  it('accepts a directed relation in the other direction', () => {
    expect(
      found({
        classes,
        relations: [rel('a', 'b', 'dependency'), rel('b', 'a', 'dependency')],
      }),
    ).toEqual([]);
  });

  it('warns of an association in the other direction', () => {
    expect(found({ classes, relations: [rel('a', 'b'), rel('b', 'a')] })).toEqual([
      { severity: 'warning', code: 'duplicate-relation', elementId: 'b-a', path: 'relations[1]' },
    ]);
  });
});

describe('navigable', () => {
  const classes = [cls('a'), cls('b')];

  it('is fine on an association', () => {
    expect(found({ classes, relations: [{ ...rel('a', 'b'), navigable: 'both' }] })).toEqual([]);
  });

  it('warns on another kind, at the field', () => {
    const relation = { ...rel('a', 'b', 'dependency'), navigable: 'to' } as const;
    expect(found({ classes, relations: [relation] })).toEqual([
      {
        severity: 'warning',
        code: 'navigable-without-association',
        elementId: 'a-b',
        path: 'relations[0].navigable',
      },
    ]);
  });
});
