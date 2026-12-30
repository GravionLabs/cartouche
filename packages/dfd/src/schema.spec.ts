import { Ajv2020 } from 'ajv/dist/2020';
import { describe, expect, it } from 'vitest';
import { DIRECTIONS, NODE_COLORS, SPACINGS, readYaml } from '@gravionlabs/cartouche-format';
import { DATA_FLOW_ELEMENT_TYPES, parseDataFlowDiagram } from '@gravionlabs/cartouche-dfd';
import format from '../../../docs/specs/data-flow-diagram-format.md?raw';
import schema from '../../../docs/specs/data-flow-diagram.schema.json';
import shop from '../../../testdata/data-flow-diagram/shop.dfd.yaml?raw';
import { FIELDS } from './fields';

const validate = new Ajv2020().compile(schema);
const sample = /```yaml\n([\s\S]*?)```/.exec(format)![1]!;

const reads = (text: string): boolean => {
  try {
    parseDataFlowDiagram(text);
    return true;
  } catch {
    return false;
  }
};

const HEAD = { kind: 'data-flow-diagram', version: 1, name: 'A' };
const ELEMENT = { id: 'e', name: 'E' };
const FLOW = { id: 'f', from: 'e', to: 'e' };
const withElement = (fields: object) => ({ ...HEAD, elements: [{ ...ELEMENT, ...fields }] });
const withFlow = (fields: object) => ({ ...HEAD, flows: [{ ...FLOW, ...fields }] });

/** The names in the first column of the first table below a heading of the description. */
const tableOf = (heading: string): string[] => {
  const table = format.split(`### ${heading}\n\n`)[1]!.split('\n\n')[0]!;
  return [...table.matchAll(/^\| `(\w+)` \|/gm)].map((match) => match[1]!);
};

describe('the JSON Schema of data flow diagrams', () => {
  it('has the fields of the reader', () => {
    const { $defs, properties } = schema;
    const of = (definition: { properties: object }) => Object.keys(definition.properties);
    expect(Object.keys(properties)).toEqual(['$schema', ...FIELDS.diagram]);
    for (const name of ['element', 'flow', 'point'] as const) {
      expect({ [name]: of($defs[name]) }).toEqual({ [name]: FIELDS[name] });
    }
  });

  it('has the fields of the description', () => {
    expect(tableOf('Diagram')).toEqual(FIELDS.diagram);
    expect(tableOf('Element')).toEqual(FIELDS.element);
    expect(tableOf('Flow')).toEqual(FIELDS.flow);
  });

  it('has the values of the reader', () => {
    const { $defs, properties } = schema;
    expect(properties.direction.enum).toEqual(DIRECTIONS);
    expect(properties.spacing.enum).toEqual(SPACINGS);
    expect($defs.element.properties.type.enum).toEqual(DATA_FLOW_ELEMENT_TYPES);
    expect($defs.element.properties.color.anyOf[0]!.enum).toEqual(NODE_COLORS);
  });

  it('has its address on the site as $id', () => {
    expect(schema.$id).toBe(
      'https://gravionlabs.github.io/cartouche/schemas/data-flow-diagram.schema.json',
    );
  });

  it('accepts the sample of the description and the fixture', () => {
    expect(validate(readYaml(sample))).toBe(true);
    expect(validate(readYaml(shop))).toBe(true);
  });

  it.each<[string, object]>([
    ['the head', HEAD],
    ['a $schema', { ...HEAD, $schema: 'x' }],
    ['empty optional texts', withElement({ parent: '', description: '', color: '#AbCdEf' })],
    ['the type process', withElement({ type: 'process' })],
    ['a boundary', withElement({ type: 'boundary' })],
    ['fractional positions', withElement({ position: { x: -1.5, y: 2 } })],
    ['a flow with empty texts', withFlow({ text: '', protocol: '' })],
  ])('and the reader both accept %s', (_what, document) => {
    expect(validate(document)).toBe(true);
    expect(reads(JSON.stringify(document))).toBe(true);
  });

  it.each<[string, object]>([
    ['no kind', { version: 1, name: 'A' }],
    ['another version', { ...HEAD, version: 2 }],
    ['an empty name', { ...HEAD, name: '' }],
    ['an unknown field', { ...HEAD, threats: [] }],
    ['an unknown direction', { ...HEAD, direction: 'up' }],
    ['null for a list', { ...HEAD, elements: null }],
    ['an element without name', { ...HEAD, elements: [{ id: 'e' }] }],
    ['an element with an empty name', withElement({ name: '' })],
    ['an unknown type', withElement({ type: 'person' })],
    ['an unknown field of an element', withElement({ external: true })],
    ['a short color', withElement({ color: '#fff' })],
    ['half a position', withElement({ position: { x: 1 } })],
    ['a flow without source', withFlow({ from: undefined })],
    ['a flow without target', withFlow({ to: undefined })],
    ['an unknown field of a flow', withFlow({ encrypted: true })],
    ['a number as protocol', withFlow({ protocol: 1 })],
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
        { id: 'p', name: 'P', parent: 'e' },
      ],
    };
    expect(validate(document)).toBe(true);
    expect(reads(JSON.stringify(document))).toBe(false);
  });
});
