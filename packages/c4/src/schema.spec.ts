import { Ajv2020 } from 'ajv/dist/2020';
import { describe, expect, it } from 'vitest';
import { DIRECTIONS, NODE_COLORS, SPACINGS, readYaml } from '@gravionlabs/cartouche-format';
import { C4_ELEMENT_TYPES, C4_SHAPES, parseC4Diagram } from '@gravionlabs/cartouche-c4';
import format from '../../../docs/specs/c4-diagram-format.md?raw';
import schema from '../../../docs/specs/c4-diagram.schema.json';
import { FIELDS } from './fields';

const validate = new Ajv2020().compile(schema);
const sample = /```yaml\n([\s\S]*?)```/.exec(format)![1]!;

const reads = (text: string): boolean => {
  try {
    parseC4Diagram(text);
    return true;
  } catch {
    return false;
  }
};

const HEAD = { kind: 'c4-diagram', version: 1, name: 'A' };
const ELEMENT = { id: 'e', name: 'E' };
const RELATION = { id: 'r', from: 'e', to: 'e' };
const withElement = (fields: object) => ({ ...HEAD, elements: [{ ...ELEMENT, ...fields }] });
const withRelation = (fields: object) => ({ ...HEAD, relations: [{ ...RELATION, ...fields }] });

describe('the JSON Schema of C4 diagrams', () => {
  it('has the fields of the reader', () => {
    const { $defs, properties } = schema;
    const of = (definition: { properties: object }) => Object.keys(definition.properties);
    expect(Object.keys(properties)).toEqual(['$schema', ...FIELDS.diagram]);
    for (const name of ['element', 'relation', 'point'] as const) {
      expect({ [name]: of($defs[name]) }).toEqual({ [name]: FIELDS[name] });
    }
  });

  it('has the values of the reader', () => {
    const { $defs, properties } = schema;
    expect(properties.direction.enum).toEqual(DIRECTIONS);
    expect(properties.spacing.enum).toEqual(SPACINGS);
    expect($defs.element.properties.type.enum).toEqual(C4_ELEMENT_TYPES);
    expect($defs.element.properties.shape.enum).toEqual(C4_SHAPES);
    expect($defs.element.properties.color.anyOf[0]!.enum).toEqual(NODE_COLORS);
  });

  it('has its address on the site as $id', () => {
    expect(schema.$id).toBe(
      'https://gravionlabs.github.io/cartouche/schemas/c4-diagram.schema.json',
    );
  });

  it('accepts the sample of the description', () => {
    expect(validate(readYaml(sample))).toBe(true);
  });

  it.each<[string, object]>([
    ['the head', HEAD],
    ['a $schema', { ...HEAD, $schema: 'x' }],
    ['empty optional texts', withElement({ parent: '', description: '', color: '#AbCdEf' })],
    ['the type system', withElement({ type: 'system', external: false })],
    ['an external person', withElement({ type: 'person', external: true })],
    ['a boundary', withElement({ type: 'boundary' })],
    ['a container with its fields', withElement({ type: 'container', technology: '' })],
    ['a queue', withElement({ type: 'container', shape: 'queue', technology: 't' })],
    ['the default shape', withElement({ type: 'container', shape: 'application' })],
    ['fractional positions', withElement({ position: { x: -1.5, y: 2 } })],
    ['a relation with empty texts', withRelation({ text: '', technology: '' })],
  ])('and the reader both accept %s', (_what, document) => {
    expect(validate(document)).toBe(true);
    expect(reads(JSON.stringify(document))).toBe(true);
  });

  it.each<[string, object]>([
    ['no kind', { version: 1, name: 'A' }],
    ['another version', { ...HEAD, version: 2 }],
    ['an empty name', { ...HEAD, name: '' }],
    ['a level', { ...HEAD, level: 'context' }],
    ['an unknown direction', { ...HEAD, direction: 'up' }],
    ['null for a list', { ...HEAD, elements: null }],
    ['an element without name', { ...HEAD, elements: [{ id: 'e' }] }],
    ['an element with an empty name', withElement({ name: '' })],
    ['an unknown type', withElement({ type: 'component' })],
    ['a technology without type', withElement({ technology: 't' })],
    ['a technology of a system', withElement({ type: 'system', technology: 't' })],
    ['an empty technology of a person', withElement({ type: 'person', technology: '' })],
    ['a shape of a boundary', withElement({ type: 'boundary', shape: 'application' })],
    ['an unknown shape', withElement({ type: 'container', shape: 'cloud' })],
    ['a number as technology', withElement({ type: 'container', technology: 1 })],
    ['a text as external', withElement({ external: 'yes' })],
    ['an unknown field of an element', withElement({ tags: [] })],
    ['a short color', withElement({ color: '#fff' })],
    ['half a position', withElement({ position: { x: 1 } })],
    ['a relation without source', withRelation({ from: undefined })],
    ['a relation without target', withRelation({ to: undefined })],
    ['a label of a relation', withRelation({ label: 'x' })],
    ['a number as text', withRelation({ text: 1 })],
  ])('and the reader both refuse %s', (_what, document) => {
    const json = JSON.stringify(document);
    expect(validate(JSON.parse(json))).toBe(false);
    expect(reads(json)).toBe(false);
  });

  // What a schema cannot say: it looks at one element at a time.
  it('cannot refuse the position of a boundary that others lie in, which the reader does', () => {
    const document = {
      ...HEAD,
      elements: [
        { ...ELEMENT, type: 'boundary', position: { x: 0, y: 0 } },
        { id: 'c', name: 'C', parent: 'e' },
      ],
    };
    expect(validate(document)).toBe(true);
    expect(reads(JSON.stringify(document))).toBe(false);
  });
});
