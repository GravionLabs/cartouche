import { ANNOTATION_FIELDS } from '@gravionlabs/cartouche-format';
import { Ajv2020 } from 'ajv/dist/2020';
import { describe, expect, it } from 'vitest';
import { DIRECTIONS, NODE_COLORS, SPACINGS, readYaml } from '@gravionlabs/cartouche-format';
import { STATE_TYPES, parseStateDiagram } from '@gravionlabs/cartouche-uml';
import format from '../../../../docs/specs/state-diagram-format.md?raw';
import schema from '../../../../docs/specs/state-diagram.schema.json';
import { FIELDS } from './fields';

const validate = new Ajv2020().compile(schema);
const sample = /```yaml\n([\s\S]*?)```/.exec(format)![1]!;

const reads = (text: string): boolean => {
  try {
    parseStateDiagram(text);
    return true;
  } catch {
    return false;
  }
};

const HEAD = { kind: 'state-diagram', version: 1, name: 'A' };
const STATE = { id: 's', name: 'S' };
const TRANSITION = { id: 't', from: 's', to: 's' };
const withState = (fields: object) => ({ ...HEAD, states: [{ ...STATE, ...fields }] });
const withTransition = (fields: object) => ({
  ...HEAD,
  transitions: [{ ...TRANSITION, ...fields }],
});

describe('the JSON Schema of state diagrams', () => {
  it('has the fields of notes and frames', () => {
    for (const name of ['note', 'frame'] as const) {
      expect(Object.keys(schema.$defs[name].properties)).toEqual(ANNOTATION_FIELDS[name]);
    }
  });

  it('has the fields of the reader', () => {
    const { $defs, properties } = schema;
    const of = (definition: { properties: object }) => Object.keys(definition.properties);
    expect(Object.keys(properties)).toEqual(['$schema', ...FIELDS.diagram]);
    for (const name of ['state', 'transition', 'point'] as const) {
      expect({ [name]: of($defs[name]) }).toEqual({ [name]: FIELDS[name] });
    }
  });

  it('has the values of the reader', () => {
    const { $defs, properties } = schema;
    expect(properties.direction.enum).toEqual(DIRECTIONS);
    expect(properties.spacing.enum).toEqual(SPACINGS);
    expect($defs.state.properties.type.enum).toEqual(STATE_TYPES);
    expect($defs.state.properties.color.anyOf[0]!.enum).toEqual(NODE_COLORS);
  });

  it('accepts the sample of the description', () => {
    expect(validate(readYaml(sample))).toBe(true);
  });

  it.each<[string, object]>([
    ['the head', HEAD],
    ['a $schema', { ...HEAD, $schema: 'x' }],
    ['empty optional texts', withState({ parent: '', entry: '', color: '#AbCdEf' })],
    ['an initial state without name', { ...HEAD, states: [{ id: 'i', type: 'initial' }] }],
    [
      'a final state with an empty name',
      { ...HEAD, states: [{ id: 'f', type: 'final', name: '' }] },
    ],
    ['a choice without name', { ...HEAD, states: [{ id: 'c', type: 'choice' }] }],
    ['a fork without name', { ...HEAD, states: [{ id: 'f', type: 'fork' }] }],
    ['a join without name', { ...HEAD, states: [{ id: 'j', type: 'join' }] }],
    ['a history without name', { ...HEAD, states: [{ id: 'h', type: 'history' }] }],
    ['the type state', withState({ type: 'state' })],
    ['fractional positions', withState({ position: { x: -1.5, y: 2 } })],
    ['a transition with empty texts', withTransition({ trigger: '', guard: '', action: '' })],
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
    ['null for a list', { ...HEAD, states: null }],
    ['a state without name', { ...HEAD, states: [{ id: 's' }] }],
    ['a state of the type state with an empty name', withState({ type: 'state', name: '' })],
    ['an unknown type', withState({ type: 'junction' })],
    ['an unknown field of a state', withState({ other: 1 })],
    ['a number as name', { ...HEAD, states: [{ id: 'f', type: 'final', name: 1 }] }],
    ['a short color', withState({ color: '#fff' })],
    ['half a position', withState({ position: { x: 1 } })],
    ['a transition without target', withTransition({ to: undefined })],
    ['a number as guard', withTransition({ guard: 1 })],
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

  // What a schema cannot say: it looks at one state at a time.
  it('cannot refuse the position of a state that others lie in, which the reader does', () => {
    const document = {
      ...HEAD,
      states: [
        { ...STATE, position: { x: 0, y: 0 } },
        { id: 'c', name: 'C', parent: 's' },
      ],
    };
    expect(validate(document)).toBe(true);
    expect(reads(JSON.stringify(document))).toBe(false);
  });
});
