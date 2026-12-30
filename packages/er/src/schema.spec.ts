import { ANNOTATION_FIELDS } from '@gravionlabs/cartouche-format';
import { Ajv2020 } from 'ajv/dist/2020';
import { describe, expect, it } from 'vitest';
import { DIRECTIONS, NODE_COLORS, SPACINGS, readYaml } from '@gravionlabs/cartouche-format';
import { CARDINALITIES, parseErDiagram } from '@gravionlabs/cartouche-er';
import format from '../../../docs/specs/er-diagram-format.md?raw';
import schema from '../../../docs/specs/er-diagram.schema.json';
import { FIELDS } from './fields';

const validate = new Ajv2020().compile(schema);
const sample = /```yaml\n([\s\S]*?)```/.exec(format)![1]!;

const reads = (text: string): boolean => {
  try {
    parseErDiagram(text);
    return true;
  } catch {
    return false;
  }
};

const HEAD = { kind: 'er-diagram', version: 1, name: 'A' };
const ENTITY = { id: 'e', name: 'E' };
const RELATIONSHIP = { id: 'r', from: 'e', to: 'e', cardinality: { from: 'one', to: 'many' } };
const withEntity = (fields: object) => ({ ...HEAD, entities: [{ ...ENTITY, ...fields }] });
const withAttribute = (fields: object) => withEntity({ attributes: [{ name: 'a', ...fields }] });
const withRelationship = (fields: object) => ({
  ...HEAD,
  relationships: [{ ...RELATIONSHIP, ...fields }],
});

describe('the JSON Schema of entity-relationship diagrams', () => {
  it('has the fields of notes and frames', () => {
    for (const name of ['note', 'frame'] as const) {
      expect(Object.keys(schema.$defs[name].properties)).toEqual(ANNOTATION_FIELDS[name]);
    }
  });

  it('has the fields of the reader', () => {
    const { $defs, properties } = schema;
    expect(Object.keys(properties)).toEqual(['$schema', ...FIELDS.diagram]);
    for (const name of ['entity', 'attribute', 'relationship', 'cardinalities', 'point'] as const) {
      const fields = FIELDS[name === 'cardinalities' ? 'cardinality' : name];
      expect({ [name]: Object.keys($defs[name].properties) }).toEqual({ [name]: fields });
    }
  });

  it('has the values of the reader', () => {
    const { $defs, properties } = schema;
    expect(properties.direction.enum).toEqual(DIRECTIONS);
    expect(properties.spacing.enum).toEqual(SPACINGS);
    expect($defs.cardinality.enum).toEqual(CARDINALITIES);
    expect($defs.entity.properties.color.anyOf[0]!.enum).toEqual(NODE_COLORS);
  });

  it('has its address on the site as $id', () => {
    expect(schema.$id).toBe(
      'https://gravionlabs.github.io/cartouche/schemas/er-diagram.schema.json',
    );
  });

  it('accepts the sample', () => {
    expect(validate(readYaml(sample))).toBe(true);
  });

  it.each<[string, object]>([
    ['the head', HEAD],
    ['a $schema', { ...HEAD, $schema: 'x' }],
    ['empty optional texts', { ...HEAD, description: '' }],
    ['an entity', withEntity({ attributes: [], color: '#AbCdEf', description: '' })],
    ['fractional positions', withEntity({ position: { x: -1.5, y: 2 } })],
    ['all flags', withAttribute({ key: true, foreign: true, unique: false, optional: false })],
    ['a relationship', withRelationship({ label: '', identifying: false })],
    ['bends', withRelationship({ bends: [{ x: 1.5, y: 2 }] })],
    ['no bends in the list', withRelationship({ bends: [] })],
    ['a free note', { ...HEAD, annotations: [{ id: 'n', type: 'note', text: 'N', color: 'red' }] }],
    ['a frame', { ...HEAD, annotations: [{ id: 'f', type: 'frame', around: ['x'] }] }],
  ])('and the reader both accept %s', (_what, document) => {
    expect(validate(document)).toBe(true);
    expect(reads(JSON.stringify(document))).toBe(true);
  });

  it.each<[string, object]>([
    ['no kind', { version: 1, name: 'A' }],
    ['another version', { ...HEAD, version: 2 }],
    ['an empty name', { ...HEAD, name: '' }],
    ['an unknown field', { ...HEAD, other: 1 }],
    ['an unknown direction', { ...HEAD, direction: 'up' }],
    ['null for a list', { ...HEAD, entities: null }],
    ['an entity without name', { ...HEAD, entities: [{ id: 'e' }] }],
    ['an unknown field of an entity', withEntity({ indexes: [] })],
    ['a short color', withEntity({ color: '#fff' })],
    ['half a position', withEntity({ position: { x: 1 } })],
    ['an attribute without name', withEntity({ attributes: [{ type: 'int' }] })],
    ['an unknown field of an attribute', withAttribute({ default: 1 })],
    ['a text as flag', withAttribute({ optional: 'yes' })],
    ['a relationship without target', withRelationship({ to: undefined })],
    ['a relationship without cardinality', withRelationship({ cardinality: undefined })],
    ['half a cardinality', withRelationship({ cardinality: { to: 'one' } })],
    ['an unknown cardinality', withRelationship({ cardinality: { from: 'two', to: 'one' } })],
    ['a text as identifying', withRelationship({ identifying: 'yes' })],
    ['half a bend', withRelationship({ bends: [{ x: 1 }] })],
    ['a note without text', { ...HEAD, annotations: [{ id: 'n', type: 'note' }] }],
    [
      'a frame without elements',
      { ...HEAD, annotations: [{ id: 'f', type: 'frame', around: [] }] },
    ],
  ])('and the reader both refuse %s', (_what, document) => {
    const json = JSON.stringify(document);
    expect(validate(JSON.parse(json))).toBe(false);
    expect(reads(json)).toBe(false);
  });
});
