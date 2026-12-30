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
  parseUseCaseDiagram,
  USE_CASE_ELEMENT_TYPES,
  USE_CASE_RELATION_KINDS,
} from '@gravionlabs/cartouche-uml';
import format from '../../../../docs/specs/use-case-diagram-format.md?raw';
import schema from '../../../../docs/specs/use-case-diagram.schema.json';
import { FIELDS } from './fields';

const validate = new Ajv2020().compile(schema);
const sample = /```yaml\n([\s\S]*?)```/.exec(format)![1]!;

const reads = (text: string): boolean => {
  try {
    parseUseCaseDiagram(text);
    return true;
  } catch {
    return false;
  }
};

const HEAD = { kind: 'use-case-diagram', version: 1, name: 'A' };
const ELEMENT = { id: 'e', name: 'E' };
const RELATION = { id: 'r', kind: 'include', from: 'e', to: 'e' };
const withElement = (fields: object) => ({ ...HEAD, elements: [{ ...ELEMENT, ...fields }] });
const withRelation = (fields: object) => ({ ...HEAD, relations: [{ ...RELATION, ...fields }] });

const withAnnotation = (annotation: object) => ({ ...HEAD, annotations: [annotation] });

describe('the JSON Schema of use case diagrams', () => {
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
    expect($defs.element.properties.type.enum).toEqual(USE_CASE_ELEMENT_TYPES);
    expect($defs.color.anyOf[0]!.enum).toEqual(NODE_COLORS);
    expect($defs.relation.properties.kind.enum).toEqual(USE_CASE_RELATION_KINDS);
  });

  it('accepts the sample of the description', () => {
    expect(validate(readYaml(sample))).toBe(true);
  });

  it.each<[string, object]>([
    ['the head', HEAD],
    ['a $schema', { ...HEAD, $schema: 'x' }],
    ['empty optional texts', withElement({ parent: '', description: '', color: '#AbCdEf' })],
    ['the type use-case', withElement({ type: 'use-case' })],
    ['an actor with a stereotype', withElement({ type: 'actor', stereotype: 'system' })],
    ['an actor with an empty stereotype', withElement({ type: 'actor', stereotype: '' })],
    ['a system', withElement({ type: 'system' })],
    ['fractional positions', withElement({ position: { x: -1.5, y: 2 } })],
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
    ['an unknown type', withElement({ type: 'package' })],
    ['a stereotype without a type', withElement({ stereotype: 's' })],
    ['a stereotype of a use case', withElement({ type: 'use-case', stereotype: 's' })],
    ['an empty stereotype of a system', withElement({ type: 'system', stereotype: '' })],
    ['a number as stereotype', withElement({ type: 'actor', stereotype: 1 })],
    ['an unknown field of an element', withElement({ extensionPoints: [] })],
    ['a short color', withElement({ color: '#fff' })],
    ['half a position', withElement({ position: { x: 1 } })],
    ['a relation without kind', withRelation({ kind: undefined })],
    ['an unknown kind of relation', withRelation({ kind: 'uses' })],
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
  it('cannot refuse the position of a system that use cases lie in, which the reader does', () => {
    const document = {
      ...HEAD,
      elements: [
        { ...ELEMENT, type: 'system', position: { x: 0, y: 0 } },
        { id: 'u', name: 'U', parent: 'e' },
      ],
    };
    expect(validate(document)).toBe(true);
    expect(reads(JSON.stringify(document))).toBe(false);
  });
});
