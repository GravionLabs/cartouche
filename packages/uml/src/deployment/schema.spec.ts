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
  DEPLOYMENT_ELEMENT_TYPES,
  DEPLOYMENT_RELATION_KINDS,
  parseDeploymentDiagram,
} from '@gravionlabs/cartouche-uml';
import format from '../../../../docs/specs/deployment-diagram-format.md?raw';
import schema from '../../../../docs/specs/deployment-diagram.schema.json';
import umlSchema from '../../../../docs/specs/uml.schema.json';
import { FIELDS } from './fields';

const validate = new Ajv2020().compile(schema);
const sample = /```yaml\n([\s\S]*?)```/.exec(format)![1]!;

const reads = (text: string): boolean => {
  try {
    parseDeploymentDiagram(text);
    return true;
  } catch {
    return false;
  }
};

const HEAD = { kind: 'deployment-diagram', version: 1, name: 'A' };
const ELEMENT = { id: 'e', name: 'E' };
const RELATION = { id: 'r', kind: 'depends-on', from: 'e', to: 'e' };
const withElement = (fields: object) => ({ ...HEAD, elements: [{ ...ELEMENT, ...fields }] });
const withRelation = (fields: object) => ({ ...HEAD, relations: [{ ...RELATION, ...fields }] });

const withAnnotation = (annotation: object) => ({ ...HEAD, annotations: [annotation] });

describe('the JSON Schema of deployment diagrams', () => {
  it('has the fields of the reader', () => {
    const { $defs, properties } = schema;
    const of = (definition: { properties: object }) => Object.keys(definition.properties);
    expect(Object.keys(properties)).toEqual(['$schema', ...FIELDS.diagram]);
    for (const name of ['element', 'relation', 'point'] as const) {
      expect({ [name]: of($defs[name]) }).toEqual({ [name]: FIELDS[name] });
    }
    expect({ note: of($defs.note), frame: of($defs.frame) }).toEqual(ANNOTATION_FIELDS);
  });

  it('has the values of the reader', () => {
    const { $defs, properties } = schema;
    expect(properties.direction.enum).toEqual(DIRECTIONS);
    expect(properties.spacing.enum).toEqual(SPACINGS);
    expect($defs.element.properties.type.enum).toEqual(DEPLOYMENT_ELEMENT_TYPES);
    expect($defs.color.anyOf[0]!.enum).toEqual(NODE_COLORS);
    expect($defs.relation.properties.kind.enum).toEqual(DEPLOYMENT_RELATION_KINDS);
  });

  it('is one of those of uml.schema.json', () => {
    expect(umlSchema.oneOf).toContainEqual({ $ref: 'deployment-diagram.schema.json' });
  });

  it('accepts the sample of the description', () => {
    expect(validate(readYaml(sample))).toBe(true);
  });

  it.each<[string, object]>([
    ['the head', HEAD],
    ['a $schema', { ...HEAD, $schema: 'x' }],
    ['empty optional texts', withElement({ parent: '', stereotype: '', color: '#AbCdEf' })],
    ['the type node with a stereotype', withElement({ type: 'node', stereotype: 's' })],
    ['an artifact', withElement({ type: 'artifact' })],
    ['fractional positions', withElement({ position: { x: -1.5, y: 2 } })],
    ['a communication path', withRelation({ kind: 'communication-path' })],
    ['a relation with an empty label', withRelation({ label: '' })],
    ['a free note', withAnnotation({ id: 'n', type: 'note', text: 'N', color: 'red' })],
    ['a frame', withAnnotation({ id: 'f', type: 'frame', name: '', around: ['e'] })],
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
    ['null for a list', { ...HEAD, elements: null }],
    ['an element without name', { ...HEAD, elements: [{ id: 'e' }] }],
    ['an element with an empty name', withElement({ name: '' })],
    ['an unknown type', withElement({ type: 'component' })],
    ['a stereotype of an artifact', withElement({ type: 'artifact', stereotype: 's' })],
    ['an empty stereotype of an artifact', withElement({ type: 'artifact', stereotype: '' })],
    ['a number as stereotype', withElement({ stereotype: 1 })],
    ['a property of a node', withElement({ replicas: 3 })],
    ['a short color', withElement({ color: '#fff' })],
    ['half a position', withElement({ position: { x: 1 } })],
    ['a relation without kind', withRelation({ kind: undefined })],
    ['an unknown kind of relation', withRelation({ kind: 'provides' })],
    ['a relation without source', withRelation({ from: undefined })],
    ['a relation without target', withRelation({ to: undefined })],
    ['a number as label', withRelation({ label: 1 })],
    ['a note without text', withAnnotation({ id: 'n', type: 'note' })],
    ['a frame without elements', withAnnotation({ id: 'f', type: 'frame', around: [] })],
    ['an unknown type of annotation', withAnnotation({ id: 'n', type: 'line', text: 'N' })],
  ])('and the reader both refuse %s', (_what, document) => {
    const json = JSON.stringify(document);
    expect(validate(JSON.parse(json))).toBe(false);
    expect(reads(json)).toBe(false);
  });

  // What a schema cannot say: it looks at one element at a time.
  it('cannot refuse the position of an element that others lie in, which the reader does', () => {
    const document = {
      ...HEAD,
      elements: [
        { ...ELEMENT, position: { x: 0, y: 0 } },
        { id: 'c', name: 'C', parent: 'e' },
      ],
    };
    expect(validate(document)).toBe(true);
    expect(reads(JSON.stringify(document))).toBe(false);
  });
});
