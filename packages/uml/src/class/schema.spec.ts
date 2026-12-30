import { Ajv2020 } from 'ajv/dist/2020';
import { describe, expect, it } from 'vitest';
import {
  ANNOTATION_FIELDS,
  DIRECTIONS,
  NODE_COLORS,
  SPACINGS,
  readYaml,
} from '@gravionlabs/cartouche-format';
import {
  NAVIGABILITIES,
  RELATION_KINDS,
  VISIBILITIES,
  parseClassDiagram,
} from '@gravionlabs/cartouche-uml';
import sample from '../../../../docs/examples/order-domain.uml.yaml?raw';
import schema from '../../../../docs/specs/class-diagram.schema.json';
import { FIELDS } from './fields';

const validate = new Ajv2020().compile(schema);

const reads = (text: string): boolean => {
  try {
    parseClassDiagram(text);
    return true;
  } catch {
    return false;
  }
};

const HEAD = { kind: 'class-diagram', version: 1, name: 'A' };
const CLASS = { id: 'c', name: 'C' };
const RELATION = { id: 'r', kind: 'association', from: 'c', to: 'c' };
const withClass = (fields: object) => ({ ...HEAD, classes: [{ ...CLASS, ...fields }] });
const withRelation = (fields: object) => ({ ...HEAD, relations: [{ ...RELATION, ...fields }] });
const withAnnotation = (annotation: object) => ({ ...HEAD, annotations: [annotation] });
const withPackage = (fields: object) => ({
  ...HEAD,
  packages: [{ id: 'p', name: 'P', ...fields }],
});

describe('the JSON Schema of class diagrams', () => {
  it('has the fields of the reader', () => {
    const { $defs, properties } = schema;
    const of = (definition: { properties: object }) => Object.keys(definition.properties);
    expect(Object.keys(properties)).toEqual(['$schema', ...FIELDS.diagram]);
    for (const name of [
      'package',
      'class',
      'attribute',
      'method',
      'relation',
      'multiplicity',
      'point',
      'size',
    ] as const) {
      expect({ [name]: of($defs[name]) }).toEqual({ [name]: FIELDS[name] });
    }
    expect({ note: of($defs.note), frame: of($defs.frame) }).toEqual(ANNOTATION_FIELDS);
  });

  it('has the values of the reader', () => {
    const { $defs, properties } = schema;
    expect(properties.direction.enum).toEqual(DIRECTIONS);
    expect(properties.spacing.enum).toEqual(SPACINGS);
    expect($defs.visibility.enum).toEqual(VISIBILITIES);
    expect($defs.relation.properties.kind.enum).toEqual(RELATION_KINDS);
    expect($defs.relation.properties.navigable.enum).toEqual(NAVIGABILITIES);
    expect($defs.color.anyOf[0]!.enum).toEqual(NODE_COLORS);
  });

  it('accepts the sample', () => {
    expect(validate(readYaml(sample))).toBe(true);
  });

  it.each<[string, object]>([
    ['the head', HEAD],
    ['a $schema', { ...HEAD, $schema: 'x' }],
    ['empty optional texts', { ...HEAD, description: '' }],
    ['a class', withClass({ abstract: false, notes: [], color: '#AbCdEf' })],
    ['members without type', withClass({ attributes: [{ visibility: '+', name: 'a' }] })],
    ['fractional positions', withClass({ position: { x: -1.5, y: 2 } })],
    ['an empty multiplicity', withRelation({ multiplicity: {} })],
    ['a navigable association', withRelation({ navigable: 'both' })],
    ['bends', withRelation({ bends: [{ x: -1.5, y: 2 }] })],
    ['no bends', withRelation({ bends: [] })],
    ['no annotations', { ...HEAD, annotations: [] }],
    ['a free note', withAnnotation({ id: 'n', type: 'note', text: 'N', to: '', color: 'red' })],
    ['a frame', withAnnotation({ id: 'f', type: 'frame', name: '', around: ['c'] })],
    ['a package', withPackage({ parent: 'q', layer: 'domain', size: { width: 0, height: 1 } })],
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
    ['null for a list', { ...HEAD, packages: null }],
    ['a class without name', { ...HEAD, classes: [{ id: 'c' }] }],
    ['an unknown field of a class', withClass({ other: 1 })],
    ['a text as abstract', withClass({ abstract: 'yes' })],
    ['an empty note', withClass({ notes: [''] })],
    ['a short color', withClass({ color: '#fff' })],
    ['half a position', withClass({ position: { x: 1 } })],
    ['a member without visibility', withClass({ methods: [{ name: 'm' }] })],
    ['a relation without target', withRelation({ to: undefined })],
    ['an unknown kind of relation', withRelation({ kind: 'uses' })],
    ['an unknown navigability', withRelation({ navigable: 'none' })],
    ['a number as multiplicity', withRelation({ multiplicity: { from: 1 } })],
    ['a point as bends', withRelation({ bends: { x: 1, y: 2 } })],
    ['half a bend', withRelation({ bends: [{ x: 1 }] })],
    ['a note without text', withAnnotation({ id: 'n', type: 'note' })],
    ['a note with around', withAnnotation({ id: 'n', type: 'note', text: 'N', around: ['c'] })],
    ['a frame without elements', withAnnotation({ id: 'f', type: 'frame', around: [] })],
    ['an unknown type of annotation', withAnnotation({ id: 'n', type: 'line', text: 'N' })],
    [
      'a wrong color of a frame',
      withAnnotation({ id: 'f', type: 'frame', around: ['c'], color: 'x' }),
    ],
    ['a list as parent', withPackage({ parent: ['q'] })],
    ['a negative size', withPackage({ size: { width: -1, height: 1 } })],
  ])('and the reader both refuse %s', (_what, document) => {
    const json = JSON.stringify(document);
    expect(validate(JSON.parse(json))).toBe(false);
    expect(reads(json)).toBe(false);
  });
});

describe('the JSON Schema and the reader on values', () => {
  it('accept a list of texts', () => {
    const document = withClass({ values: ['A', 'B'] });
    expect(validate(document)).toBe(true);
    expect(reads(JSON.stringify(document))).toBe(true);
  });

  it.each<[string, unknown]>([
    ['an empty value', ['']],
    ['a value that is no text', [1]],
    ['no list', 'A'],
  ])('refuse %s', (_what, values) => {
    const document = withClass({ values });
    expect(validate(document)).toBe(false);
    expect(reads(JSON.stringify(document))).toBe(false);
  });
});
