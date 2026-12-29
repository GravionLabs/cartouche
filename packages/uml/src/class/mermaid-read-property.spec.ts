import { DiagramFormatError, DIRECTIONS } from '@gravionlabs/cartouche-format';
import {
  CLASS_DIAGRAM_KIND,
  CLASS_DIAGRAM_VERSION,
  type ClassDiagram,
  parseClassDiagram,
  readClassDiagramMermaid,
  NAVIGABILITIES,
  RELATION_KINDS,
  renderClassDiagramMermaid,
  serializeClassDiagram,
  VISIBILITIES,
} from '@gravionlabs/cartouche-uml';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { nonEmpty, record, RUNS, text as awkward } from '../testing-arbitraries';

/** Text as Mermaid can hold it: on one line, without space around it. */
const oneLine = (value: string) => value.replace(/\s+/g, ' ').trim();
const value = fc
  .oneof(nonEmpty, fc.constantFrom('a "b" <c> #35; ~d~ *e* $f$ %% {g} (h) : i', 'a = b : c'))
  .map(oneLine)
  .filter((v) => v !== '');
const optional = fc.oneof(fc.constant(''), value);
const visibility = fc.constantFrom(...VISIBILITIES);
const some = <T>(item: fc.Arbitrary<T>, minLength = 0) =>
  fc.array(item, { minLength, maxLength: 3 });

const plainClass = record(
  {
    name: value,
    stereotype: value.filter((v) => !/(^|,)\s*abstract$/i.test(v)),
    abstract: fc.constant(true),
    attributes: some(
      record({ visibility, static: fc.constant(true), name: value, type: optional }, [
        'visibility',
        'name',
        'type',
      ]),
    ),
    // Mermaid takes one mark per member: a method with both is only for the file.
    methods: some(
      fc
        .tuple(
          record({ visibility, name: value, params: optional, returns: optional }, [
            'visibility',
            'name',
            'params',
            'returns',
          ]),
          fc.constantFrom({}, { static: true }, { abstract: true }),
        )
        .map(([method, mark]) => ({ ...method, ...mark })),
    ),
    notes: some(
      value.filter((v) => !/\\n|<br\s?\/?>/i.test(v)),
      1,
    ),
  },
  ['name', 'attributes', 'methods'],
);

/** Only the values of an enumeration are read back as values. */
const classValue = fc.oneof(
  plainClass,
  fc
    .tuple(plainClass, fc.constantFrom('enumeration', 'enum'), some(value, 1))
    .map(([c, stereotype, values]) => ({ ...c, stereotype, values })),
);

/**
 * Any diagram that Mermaid can express: no package without classes, no relation to a class that is
 * not there. Classes stand in the order of the writer, those of packages first.
 */
const diagrams: fc.Arbitrary<ClassDiagram> = fc
  .tuple(
    some(record({ name: value, classes: some(classValue, 1) }, ['name', 'classes'])),
    some(classValue),
  )
  .chain(([groups, loose]) => {
    const classes = [
      ...groups.flatMap((g, i) => g.classes.map((c) => ({ ...c, package: `p${i}` }))),
      ...loose,
    ].map((c, i) => ({ ...c, id: `c${i}` }));
    // Without classes there are no relations.
    const end = fc.constantFrom(...(classes.length > 0 ? classes.map((c) => c.id) : ['']));
    const relation = record(
      {
        kind: fc.constantFrom(...RELATION_KINDS),
        from: end,
        to: end,
        navigable: fc.constantFrom(...NAVIGABILITIES),
        label: value,
        multiplicity: record({ from: value, to: value }, []).filter(
          (m) => Object.keys(m).length > 0,
        ),
      },
      ['kind', 'from', 'to'],
    ).map(({ navigable, ...r }) =>
      // Mermaid has no arrowhead for another kind.
      r.kind === 'association' && navigable ? { ...r, navigable } : r,
    );
    return record(
      {
        kind: fc.constant(CLASS_DIAGRAM_KIND),
        version: fc.constant(CLASS_DIAGRAM_VERSION),
        name: value,
        description: value,
        direction: fc.constantFrom(...DIRECTIONS),
        packages: fc.constant(groups.map((g, i) => ({ id: `p${i}`, name: g.name }))),
        classes: fc.constant(classes),
        relations:
          classes.length === 0
            ? fc.constant([])
            : some(relation).map((all) => all.map((r, i) => ({ ...r, id: `r${i}` }))),
      },
      ['kind', 'version', 'name', 'packages', 'classes', 'relations'],
    );
  })
  // An empty diagram is written with `direction TB` whether it says so or not.
  .filter((d) => d.classes.length > 0 || d.direction !== 'top-bottom');

/** Packages in one another, each with a class of its own, so that none is left out as empty. */
const nestedPackages: fc.Arbitrary<ClassDiagram> = fc
  .array(fc.option(fc.nat(), { nil: undefined }), { minLength: 1, maxLength: 8 })
  .map((parents) => {
    const packages = parents.map((parent, i) => ({
      id: `p${i}`,
      name: `N${i}`,
      ...(parent !== undefined && i > 0 && { parent: `p${parent % i}` }),
    }));
    const classes = packages.map((p, i) => ({
      id: `c${i}`,
      name: `C${i}`,
      package: p.id,
      attributes: [],
      methods: [],
    }));
    return {
      kind: CLASS_DIAGRAM_KIND,
      version: CLASS_DIAGRAM_VERSION,
      name: 'shop',
      packages,
      classes,
      relations: [],
    };
  });

/** Which package each package lies in and which package each class is in, by their names. */
function placement({ packages, classes }: ClassDiagram) {
  const nameOf = new Map(packages.map((p) => [p.id, p.name]));
  return {
    packages: packages
      .map((p) => JSON.stringify([p.name, p.parent === undefined ? null : nameOf.get(p.parent)]))
      .sort(),
    classes: classes
      .map((c) => JSON.stringify([c.name, c.package === undefined ? null : nameOf.get(c.package)]))
      .sort(),
  };
}

/** The model with ids that say only which element is meant: its place in its list. */
function withoutIds({ packages, classes, relations, ...rest }: ClassDiagram) {
  const packageAt = new Map(packages.map((p, i) => [p.id, `${i}`]));
  const classAt = new Map(classes.map((c, i) => [c.id, `${i}`]));
  return {
    ...rest,
    packages: packages.map((p, i) => ({ ...p, id: `${i}` })),
    classes: classes.map((c, i) => ({
      ...c,
      id: `${i}`,
      ...(c.package !== undefined && { package: packageAt.get(c.package) }),
    })),
    relations: relations.map((r, i) => ({
      ...r,
      id: `${i}`,
      from: classAt.get(r.from),
      to: classAt.get(r.to),
    })),
  };
}

/** So many empty namespaces, one after the other. */
function namespaces(count: number): string {
  return Array.from({ length: count }, (_, i) => `namespace x${i} {\n}\n`).join('');
}

/** What reading throws; nothing when it gives a model. */
function thrownBy(input: string): unknown {
  try {
    readClassDiagramMermaid(input);
    return undefined;
  } catch (error) {
    return error;
  }
}

describe('Mermaid, property-based', () => {
  it('reads back what the writer wrote', () => {
    fc.assert(
      fc.property(diagrams, (diagram) => {
        const { model, notes } = readClassDiagramMermaid(renderClassDiagramMermaid(diagram));
        expect(withoutIds(model)).toStrictEqual(withoutIds(diagram));
        expect(notes).toEqual([]);
      }),
      RUNS,
    );
  });

  it('keeps the nesting of packages and the short names when the writer wrote them', () => {
    fc.assert(
      fc.property(nestedPackages, (diagram) => {
        const { model, notes } = readClassDiagramMermaid(renderClassDiagramMermaid(diagram));
        expect(notes).toEqual([]);
        expect(placement(model)).toStrictEqual(placement(diagram));
      }),
      RUNS,
    );
  });

  const piece = fc.oneof(
    fc.constantFrom(
      'class ',
      'namespace ',
      'note ',
      'for ',
      '{',
      '}',
      '\n',
      ' ',
      '"',
      '~',
      '<<',
      '>>',
      ':',
      '(',
      ')',
      '--',
      '..',
      '.',
      'namespace `A..B` {',
      'namespace `.A` {',
      '<|',
      '|>',
      '<',
      '>',
      '*',
      'o',
      '$',
      'A',
      'B',
      '[',
      ']',
      '`',
      '%%',
      '---',
      ':::',
      'accDescr',
      'click ',
      'style ',
      'direction ',
      '#35;',
      ',',
    ),
    awkward,
  );

  it('gives a model that can be saved, or a format error with a position, for any text', () => {
    fc.assert(
      fc.property(fc.array(piece, { maxLength: 30 }), fc.boolean(), (parts, headed) => {
        const input = (headed ? 'classDiagram\n' : '') + parts.join('');
        const error = thrownBy(input);
        const model = error === undefined ? readClassDiagramMermaid(input).model : undefined;
        expect(
          error === undefined ||
            (error instanceof DiagramFormatError && (error.range?.line ?? 0) > 0),
        ).toBe(true);
        expect(model && parseClassDiagram(serializeClassDiagram(model))).toStrictEqual(model);
      }),
      { numRuns: 2000 },
    );
  });

  it.each([
    ['spaces', ' '.repeat(200_000) + 'x'],
    ['generics', `class A${'~a'.repeat(100_000)}`],
    ['a long name', `${'a.'.repeat(100_000)} -- B`],
    ['members', `class A {\n${'+a b c~d~ *$\n'.repeat(30_000)}}`],
    ['open parentheses', `A : ${'('.repeat(200_000)}`],
    ['an open note', `note for A "${'\n'.repeat(100_000)}`],
    ['one relation again and again', 'A -- B\n'.repeat(30_000)],
    ['classifiers', `A : ${'*'.repeat(200_000)}x`],
    ['comments', 'A -- B %% c\n'.repeat(30_000)],
    ['directives', '%%{a}%% '.repeat(30_000)],
    ['directives without an end in comments', '%% %%{a\n'.repeat(30_000)],
    ['spaces in a label', `class A[${' '.repeat(200_000)}`],
    ['annotations', `class A ${'<<'.repeat(100_000)}`],
    [
      'namespaces in one with a long name',
      `namespace ${'a'.repeat(17_000)} {\n${namespaces(4000)}}`,
    ],
    [
      'namespaces in one with a name at the limit',
      `namespace ${'a'.repeat(990)} {\n${namespaces(20_000)}}`,
    ],
  ])('takes no longer than linear for %s', (_, body) => {
    const start = Date.now();
    const error = thrownBy(`classDiagram\n${body}`);
    expect(error === undefined || error instanceof DiagramFormatError).toBe(true);
    expect(Date.now() - start).toBeLessThan(2000);
  });
});
