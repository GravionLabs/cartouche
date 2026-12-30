import { ANNOTATION_FIELDS } from '@gravionlabs/cartouche-format';
import { Ajv2020 } from 'ajv/dist/2020';
import { describe, expect, it } from 'vitest';
import { DIRECTIONS, NODE_COLORS, SPACINGS, readYaml } from '@gravionlabs/cartouche-format';
import { ACTIVITY_NODE_TYPES, parseActivityDiagram } from '@gravionlabs/cartouche-uml';
import format from '../../../../docs/specs/activity-diagram-format.md?raw';
import schema from '../../../../docs/specs/activity-diagram.schema.json';
import { FIELDS } from './fields';

const validate = new Ajv2020().compile(schema);
const sample = /```yaml\n([\s\S]*?)```/.exec(format)![1]!;

const reads = (text: string): boolean => {
  try {
    parseActivityDiagram(text);
    return true;
  } catch {
    return false;
  }
};

const HEAD = { kind: 'activity-diagram', version: 1, name: 'A' };
const LANE = { id: 'l', name: 'L' };
const NODE = { id: 'a', name: 'N' };
const FLOW = { id: 'f', from: 'a', to: 'a' };
const withNode = (fields: object) => ({ ...HEAD, nodes: [{ ...NODE, ...fields }] });
const ofType = (type: string, fields: object = {}) => ({
  ...HEAD,
  nodes: [{ id: 'a', type, ...fields }],
});
const withFlow = (fields: object) => ({ ...HEAD, flows: [{ ...FLOW, ...fields }] });

describe('the JSON Schema of activity diagrams', () => {
  it('has the fields of notes and frames', () => {
    for (const name of ['note', 'frame'] as const) {
      expect(Object.keys(schema.$defs[name].properties)).toEqual(ANNOTATION_FIELDS[name]);
    }
  });

  it('has the fields of the reader', () => {
    const { $defs, properties } = schema;
    const of = (definition: { properties: object }) => Object.keys(definition.properties);
    expect(Object.keys(properties)).toEqual(['$schema', ...FIELDS.diagram]);
    for (const name of ['lane', 'node', 'flow', 'point'] as const) {
      expect({ [name]: of($defs[name]) }).toEqual({ [name]: FIELDS[name] });
    }
  });

  it('has the values of the reader', () => {
    const { $defs, properties } = schema;
    expect(properties.direction.enum).toEqual(DIRECTIONS);
    expect(properties.spacing.enum).toEqual(SPACINGS);
    expect($defs.node.properties.type.enum).toEqual(ACTIVITY_NODE_TYPES);
    expect($defs.node.properties.color.anyOf[0]!.enum).toEqual(NODE_COLORS);
  });

  it('accepts the sample of the description', () => {
    expect(validate(readYaml(sample))).toBe(true);
  });

  it.each<[string, object]>([
    ['the head', HEAD],
    ['a $schema', { ...HEAD, $schema: 'x' }],
    ['empty optional texts', withNode({ description: '', color: '#AbCdEf' })],
    ['the type action', withNode({ type: 'action' })],
    ['an initial node', ofType('initial')],
    ['a final node', ofType('final')],
    ['a fork', ofType('fork')],
    ['a decision without name', ofType('decision')],
    ['a decision with an empty name', ofType('decision', { name: '' })],
    ['lanes and the lane of a node', { ...withNode({ lane: 'l' }), lanes: [LANE] }],
    ['an empty list of lanes and an empty lane', { ...withNode({ lane: '' }), lanes: [] }],
    ['a lane that does not exist', withNode({ lane: 'gone' })],
    ['fractional positions', withNode({ position: { x: -1.5, y: 2 } })],
    ['a flow with an empty guard', withFlow({ guard: '' })],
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
    ['null for a list', { ...HEAD, nodes: null }],
    ['an action without name', { ...HEAD, nodes: [{ id: 'a' }] }],
    ['an action with an empty name', withNode({ type: 'action', name: '' })],
    ['a named initial node', ofType('initial', { name: 'N' })],
    ['a named final node', ofType('final', { name: 'N' })],
    ['a fork with an empty name', ofType('fork', { name: '' })],
    ['a number as name of a decision', ofType('decision', { name: 1 })],
    ['an unknown type', withNode({ type: 'merge' })],
    ['an unknown field of a node', withNode({ other: 1 })],
    ['a short color', withNode({ color: '#fff' })],
    ['a lane without name', { ...HEAD, lanes: [{ id: 'l' }] }],
    ['a lane with an empty name', { ...HEAD, lanes: [{ ...LANE, name: '' }] }],
    ['a lane without id', { ...HEAD, lanes: [{ name: 'L' }] }],
    ['an unknown field of a lane', { ...HEAD, lanes: [{ ...LANE, other: 1 }] }],
    ['a number as lane of a node', withNode({ lane: 1 })],
    ['half a position', withNode({ position: { x: 1 } })],
    ['a flow without target', withFlow({ to: undefined })],
    ['a number as guard', withFlow({ guard: 1 })],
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
