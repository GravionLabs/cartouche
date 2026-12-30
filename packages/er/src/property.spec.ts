import { ANNOTATION_FIELDS } from '@gravionlabs/cartouche-format';
import {
  ER_DIAGRAM_KIND,
  ER_DIAGRAM_VERSION,
  type ErDiagram,
  addAttribute,
  addEntity,
  addRelationship,
  changeAttribute,
  changeEntity,
  changeRelationship,
  clearPositions,
  erDiagramKind,
  moveAttribute,
  moveEntity,
  moveRelationship,
  removeAttribute,
  removeEntity,
  removeRelationship,
  setDirection,
  setSpacing,
  validateErDiagram,
} from '@gravionlabs/cartouche-er';
import { DIRECTIONS, SPACINGS } from '@gravionlabs/cartouche-format';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { erDiagramAnnotations } from './annotations';
import { FIELDS } from './fields';
import {
  RUNS,
  annotated,
  bends,
  itRefusesBadInput,
  itRoundTrips,
  record,
  text,
} from './testing-arbitraries';
import { cardinality, color, diagrams } from './testing-diagrams';

const parse = (input: string) => erDiagramKind.parse(input).model;
const serialize = (model: ErDiagram) => erDiagramKind.serialize(model);

const withAnnotations = annotated(diagrams, (diagram) => erDiagramAnnotations.targets(diagram));

describe('entity-relationship diagram file, property-based', () => {
  itRoundTrips(withAnnotations, parse, serialize);
  itRefusesBadInput(
    withAnnotations,
    parse,
    serialize,
    { kind: ER_DIAGRAM_KIND, version: ER_DIAGRAM_VERSION, name: 'A' },
    [...new Set([...Object.values(FIELDS), ...Object.values(ANNOTATION_FIELDS)].flat())],
  );
});

type Edit = (diagram: ErDiagram) => ErDiagram;

/** The id of one of the elements, picked by `n`; with none, an id that nothing has. */
const pick = (list: readonly { id: string }[], n: number): string =>
  list[n % list.length]?.id ?? 'none';

const index = fc.nat({ max: 3 });
const orUndefined = <T>(value: fc.Arbitrary<T>) => fc.option(value, { nil: undefined });
const marks = record({ from: cardinality, to: cardinality }, ['from', 'to']);
const loose = record({ name: text, type: text, key: fc.boolean(), optional: fc.boolean() }, [
  'name',
  'type',
]);

/** Any edit, also one with empty texts, `false` flags and places that nothing has. */
const edit: fc.Arbitrary<Edit> = fc.oneof(
  fc.tuple(text, fc.array(loose, { maxLength: 2 })).map(
    ([name, attributes]): Edit =>
      (d) =>
        addEntity(d, { name, attributes }),
  ),
  fc.tuple(index, orUndefined(text), orUndefined(text), orUndefined(color)).map(
    ([n, name, description, color]): Edit =>
      (d) =>
        changeEntity(d, pick(d.entities, n), { name, description, color }),
  ),
  fc.tuple(index, fc.double({ noNaN: true, min: -1e6, max: 1e6 })).map(
    ([n, x]): Edit =>
      (d) =>
        moveEntity(d, pick(d.entities, n), { x, y: -x }),
  ),
  index.map(
    (n): Edit =>
      (d) =>
        removeEntity(d, pick(d.entities, n)),
  ),
  fc.tuple(index, loose).map(
    ([n, a]): Edit =>
      (d) =>
        addAttribute(d, pick(d.entities, n), a),
  ),
  fc.tuple(index, index, loose).map(
    ([n, i, a]): Edit =>
      (d) =>
        changeAttribute(d, pick(d.entities, n), i, a),
  ),
  fc.tuple(index, index, index).map(
    ([n, i, to]): Edit =>
      (d) =>
        moveAttribute(d, pick(d.entities, n), i, to),
  ),
  fc.tuple(index, index).map(
    ([n, i]): Edit =>
      (d) =>
        removeAttribute(d, pick(d.entities, n), i),
  ),
  fc.tuple(index, index, orUndefined(text), marks).map(
    ([a, b, label, cardinality]): Edit =>
      (d) =>
        addRelationship(d, {
          from: pick(d.entities, a),
          to: pick(d.entities, b),
          ...(label === undefined ? {} : { label }),
          cardinality,
        }),
  ),
  fc.tuple(index, index, orUndefined(text), fc.boolean(), orUndefined(marks)).map(
    ([n, to, label, identifying, cardinality]): Edit =>
      (d) =>
        changeRelationship(d, pick(d.relationships, n), {
          to: pick(d.entities, to),
          label,
          identifying,
          cardinality,
        }),
  ),
  fc.tuple(index, orUndefined(fc.oneof(bends, fc.constant([])))).map(
    ([n, bends]): Edit =>
      (d) =>
        changeRelationship(d, pick(d.relationships, n), { bends }),
  ),
  fc.tuple(index, index).map(
    ([n, to]): Edit =>
      (d) =>
        moveRelationship(d, pick(d.relationships, n), to),
  ),
  index.map(
    (n): Edit =>
      (d) =>
        removeRelationship(d, pick(d.relationships, n)),
  ),
  fc.constant<Edit>(clearPositions),
  orUndefined(fc.constantFrom(...DIRECTIONS)).map(
    (direction): Edit =>
      (d) =>
        setDirection(d, direction),
  ),
  orUndefined(fc.constantFrom(...SPACINGS)).map(
    (spacing): Edit =>
      (d) =>
        setSpacing(d, spacing),
  ),
);

const freeze = <T>(value: T): T => {
  if (typeof value === 'object' && value !== null) {
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  }
  return value;
};

describe('edits of entity-relationship diagrams, property-based', () => {
  it('leave their input, give a model that reads back, and the same model for no change', () => {
    fc.assert(
      fc.property(diagrams, fc.array(edit, { maxLength: 8 }), (start, edits) => {
        let model = start;
        // The file of `model`, kept so that no step writes it a second time.
        let written = serialize(start);
        for (const apply of edits) {
          const next = apply(freeze(model));
          const file = serialize(next);
          expect(parse(file)).toStrictEqual(next);
          // The same model exactly when the file is the same.
          expect(next === model).toBe(file === written);
          const ids = [...next.entities, ...next.relationships].map(({ id }) => id);
          expect(new Set(ids).size).toBe(ids.length);
          model = next;
          written = file;
        }
      }),
      RUNS,
    );
  });

  it('remove an entity without leaving a relationship of it', () => {
    fc.assert(
      fc.property(diagrams, index, (model, n) => {
        const id = pick(model.entities, n);
        const next = removeEntity(model, id);
        if (next === model) return;
        expect(next.relationships.filter((r) => r.from === id || r.to === id)).toEqual([]);
      }),
      RUNS,
    );
  });

  it('give findings for any diagram, each with a place in it', () => {
    fc.assert(
      fc.property(diagrams, (model) => {
        for (const { elementId, path } of validateErDiagram(model)) {
          expect(erDiagramKind.elementAt(model, path)).toBe(elementId);
        }
      }),
      RUNS,
    );
  });
});
