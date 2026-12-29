import { Ajv2020 } from 'ajv/dist/2020';
import { describe, expect, it } from 'vitest';
import { DIRECTIONS, NODE_COLORS, SPACINGS, readYaml } from '@gravionlabs/cartouche-format';
import {
  FLOWCHART_ARROWS,
  FLOWCHART_LINE_STYLES,
  FLOWCHART_NODE_TYPES,
  FLOWCHART_SHAPES,
  parseFlowchart,
} from '@gravionlabs/cartouche-flowchart';
import format from '../../../docs/specs/flowchart-format.md?raw';
import schema from '../../../docs/specs/flowchart.schema.json';
import { FIELDS } from './fields';

const validate = new Ajv2020().compile(schema);
const sample = /```yaml\n([\s\S]*?)```/.exec(format)![1]!;

const reads = (text: string): boolean => {
  try {
    parseFlowchart(text);
    return true;
  } catch {
    return false;
  }
};

const HEAD = { kind: 'flowchart', version: 1, name: 'A' };
const NODE = { id: 'n', text: 'N' };
const LINE = { id: 'l', from: 'n', to: 'n' };
const withNode = (fields: object) => ({ ...HEAD, nodes: [{ ...NODE, ...fields }] });
const withLine = (fields: object) => ({ ...HEAD, lines: [{ ...LINE, ...fields }] });

describe('the JSON Schema of flowcharts', () => {
  it('has the fields of the reader', () => {
    const { $defs, properties } = schema;
    const of = (definition: { properties: object }) => Object.keys(definition.properties);
    expect(Object.keys(properties)).toEqual(['$schema', ...FIELDS.diagram]);
    for (const name of ['node', 'line', 'point'] as const) {
      expect({ [name]: of($defs[name]) }).toEqual({ [name]: FIELDS[name] });
    }
  });

  it('has the values of the reader', () => {
    const { $defs, properties } = schema;
    expect(properties.direction.enum).toEqual(DIRECTIONS);
    expect(properties.spacing.enum).toEqual(SPACINGS);
    expect($defs.node.properties.type.enum).toEqual(FLOWCHART_NODE_TYPES);
    expect($defs.node.properties.shape.enum).toEqual(FLOWCHART_SHAPES);
    expect($defs.node.properties.color.anyOf[0]!.enum).toEqual(NODE_COLORS);
    expect($defs.line.properties.style.enum).toEqual(FLOWCHART_LINE_STYLES);
    expect($defs.line.properties.arrow.enum).toEqual(FLOWCHART_ARROWS);
  });

  it('has its address on the site as $id', () => {
    expect(schema.$id).toBe(
      'https://gravionlabs.github.io/cartouche/schemas/flowchart.schema.json',
    );
  });

  it('accepts the sample of the description', () => {
    expect(validate(readYaml(sample))).toBe(true);
  });

  it.each<[string, object]>([
    ['the head', HEAD],
    ['a $schema', { ...HEAD, $schema: 'x' }],
    ['an empty parent and a color', withNode({ parent: '', color: '#AbCdEf' })],
    ['the defaults', withNode({ type: 'node', shape: 'process' })],
    ['a shape without type', withNode({ shape: 'input-output' })],
    ['a group', withNode({ type: 'group', position: { x: 0, y: 0 } })],
    ['fractional positions', withNode({ position: { x: -1.5, y: 2 } })],
    ['a line with an empty text', withLine({ text: '' })],
    ['a line with a style and an arrow', withLine({ style: 'thick', arrow: 'none' })],
  ])('and the reader both accept %s', (_what, document) => {
    expect(validate(document)).toBe(true);
    expect(reads(JSON.stringify(document))).toBe(true);
  });

  it.each<[string, object]>([
    ['no kind', { version: 1, name: 'A' }],
    ['another version', { ...HEAD, version: 2 }],
    ['an empty name', { ...HEAD, name: '' }],
    ['an unknown field', { ...HEAD, lanes: [] }],
    ['an unknown direction', { ...HEAD, direction: 'up' }],
    ['null for a list', { ...HEAD, nodes: null }],
    ['a node without text', { ...HEAD, nodes: [{ id: 'n' }] }],
    ['a node with an empty text', withNode({ text: '' })],
    ['an unknown type', withNode({ type: 'lane' })],
    ['an unknown shape', withNode({ shape: 'hexagon' })],
    ['a shape of a group', withNode({ type: 'group', shape: 'process' })],
    ['an unknown field of a node', withNode({ link: 'x' })],
    ['a short color', withNode({ color: '#fff' })],
    ['half a position', withNode({ position: { x: 1 } })],
    ['a line without source', withLine({ from: undefined })],
    ['a line without target', withLine({ to: undefined })],
    ['the style solid, which is no value', withLine({ style: 'solid' })],
    ['the arrow end, which is no value', withLine({ arrow: 'end' })],
    ['a label of a line', withLine({ label: 'x' })],
    ['a number as text', withLine({ text: 1 })],
  ])('and the reader both refuse %s', (_what, document) => {
    const json = JSON.stringify(document);
    expect(validate(JSON.parse(json))).toBe(false);
    expect(reads(json)).toBe(false);
  });

  // What a schema cannot say: it looks at one node at a time.
  it('cannot refuse the position of a group that others lie in, which the reader does', () => {
    const document = {
      ...HEAD,
      nodes: [
        { ...NODE, type: 'group', position: { x: 0, y: 0 } },
        { id: 'm', text: 'M', parent: 'n' },
      ],
    };
    expect(validate(document)).toBe(true);
    expect(reads(JSON.stringify(document))).toBe(false);
  });
});
