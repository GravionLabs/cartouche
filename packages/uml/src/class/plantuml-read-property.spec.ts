import { DiagramFormatError, DIRECTIONS } from '@gravionlabs/cartouche-format';
import {
  CLASS_DIAGRAM_KIND,
  CLASS_DIAGRAM_VERSION,
  type ClassDiagram,
  NAVIGABILITIES,
  parseClassDiagram,
  readClassDiagramPlantUml,
  RELATION_KINDS,
  renderClassDiagramPlantUml,
  serializeClassDiagram,
  VISIBILITIES,
} from '@gravionlabs/cartouche-uml';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { nonEmpty, record, RUNS, text as awkward } from '../testing-arbitraries';

/** Text as PlantUML holds it: on one line, without space around it. */
const oneLine = (value: string) => value.replace(/[\s\p{Cc}\p{Co}]+/gu, ' ').trim();
const value = fc
  .oneof(
    nonEmpty,
    fc.constantFrom(
      'a : b',
      'a(b',
      'x) : (y',
      'f: () => void',
      '"a" <b> <<c>> {d} \\n @enduml',
      "/' e '/",
      '-- ** __ ==',
      '€',
      '?',
    ),
  )
  .map(oneLine)
  .filter((v) => v !== '');
const optional = fc.oneof(fc.constant(''), value);
const visibility = fc.constantFrom(...VISIBILITIES);
const some = <T>(item: fc.Arbitrary<T>, minLength = 0) =>
  fc.array(item, { minLength, maxLength: 3 });

const plainClass = record(
  {
    name: value,
    stereotype: value,
    abstract: fc.constant(true),
    attributes: some(
      record({ visibility, static: fc.constant(true), name: value, type: optional }, [
        'visibility',
        'name',
        'type',
      ]),
    ),
    methods: some(
      record(
        {
          visibility,
          static: fc.constant(true),
          abstract: fc.constant(true),
          name: value,
          params: optional,
          returns: optional,
        },
        ['visibility', 'name', 'params', 'returns'],
      ),
    ),
    notes: some(value, 1),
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

/** Any diagram without references to what is not there. */
const diagrams: fc.Arbitrary<ClassDiagram> = fc
  .tuple(
    some(record({ name: value, layer: value, description: value }, ['name'])),
    fc.array(fc.nat(), { minLength: 3, maxLength: 3 }),
    some(classValue),
  )
  .chain(([groups, places, drafts]) => {
    // A package lies in one before it or in none.
    const packages = groups.map((group, i) => {
      const parent = places[i]! % (i + 1);
      return { ...group, id: `p${i}`, ...(parent < i && { parent: `p${parent}` }) };
    });
    const classes = drafts.map((c, i) => {
      const place = (places[i % 3]! + i) % (packages.length + 1);
      return { ...c, id: `c${i}`, ...(place < packages.length && { package: `p${place}` }) };
    });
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
    );
    return record(
      {
        kind: fc.constant(CLASS_DIAGRAM_KIND),
        version: fc.constant(CLASS_DIAGRAM_VERSION),
        name: value,
        description: value,
        direction: fc.constantFrom(...DIRECTIONS),
        packages: fc.constant(packages),
        classes: fc.constant(classes),
        relations:
          classes.length === 0
            ? fc.constant([])
            : some(relation).map((all) => all.map((r, i) => ({ ...r, id: `r${i}` }))),
      },
      ['kind', 'version', 'name', 'packages', 'classes', 'relations'],
    );
  });

/** JSON with the keys of every object in order, so that equal values give equal texts. */
const canonical = (value: unknown): string =>
  JSON.stringify(value, (_, v: unknown) =>
    typeof v === 'object' && v !== null && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)))
      : v,
  );

/**
 * The diagram without ids and order of the classes and packages, and without what the documentation
 * of the writer lists as not shown.
 */
function shown(diagram: ClassDiagram) {
  const { description: _description, direction, packages, classes, relations, ...rest } = diagram;
  const path = (id: string | undefined): string[] => {
    const found = packages.find((p) => p.id === id);
    return found ? [...path(found.parent), found.name] : [];
  };
  const classOf = new Map(
    classes.map(({ id, package: within, ...c }) => [id, canonical({ ...c, within: path(within) })]),
  );
  const down = direction === 'top-bottom' || direction === 'bottom-top';
  return {
    ...rest,
    ...(direction && { direction: down ? 'top-bottom' : 'left-right' }),
    packages: packages.map((p) => canonical(path(p.id))).sort(),
    classes: [...classOf.values()].sort(),
    relations: relations.map(({ id: _id, from, to, navigable, ...r }) => ({
      ...r,
      ...(r.kind === 'association' && navigable && { navigable }),
      from: classOf.get(from),
      to: classOf.get(to),
    })),
  };
}

/** The model that reading gives, or what it throws. */
function outcome(input: string): { model?: ClassDiagram; error?: unknown } {
  try {
    return { model: readClassDiagramPlantUml(input).model };
  } catch (error) {
    return { error };
  }
}

describe('PlantUML, property-based', () => {
  it('reads back what the writer wrote', () => {
    fc.assert(
      fc.property(diagrams, (diagram) => {
        const { model, notes } = readClassDiagramPlantUml(renderClassDiagramPlantUml(diagram));
        expect(shown(model)).toStrictEqual(shown(diagram));
        expect(notes).toEqual([]);
      }),
      RUNS,
    );
  });

  const piece = fc.oneof(
    fc.constantFrom(
      'class ',
      'enum ',
      'package ',
      'note ',
      'left of ',
      'skinparam ',
      '<style>',
      '!define ',
      'as ',
      'title ',
      '{',
      '}',
      '\n',
      ' ',
      '"',
      "'",
      "/'",
      '<<',
      '>>',
      '<',
      '>',
      ':',
      '(',
      ')',
      '-',
      '.',
      '|',
      '*',
      'o',
      'A',
      'B',
      '<U+003C>',
    ),
    awkward,
  );

  it('gives a model that can be saved, or a format error with a position, for any text', () => {
    fc.assert(
      fc.property(fc.array(piece, { maxLength: 30 }), (parts) => {
        const input = `@startuml\n${parts.join('')}\n@enduml`;
        const { model, error } = outcome(input);
        expect(
          model !== undefined ||
            (error instanceof DiagramFormatError && (error.range?.line ?? 0) > 0),
        ).toBe(true);
        expect(model && parseClassDiagram(serializeClassDiagram(model))).toStrictEqual(model);
      }),
      { numRuns: 2000 },
    );
  });
});
