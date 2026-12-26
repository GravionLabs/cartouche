import { Ajv2020 } from 'ajv/dist/2020';
import { describe, expect, it } from 'vitest';
import { NODE_COLORS, readYaml } from '@gravionlabs/cartouche-format';
import { parseMindMap } from '@gravionlabs/cartouche-mindmap';
import format from '../../../docs/specs/mindmap-format.md?raw';
import schema from '../../../docs/specs/mindmap.schema.json';
import { FIELDS } from './fields';

const validate = new Ajv2020().compile(schema);
const sample = /```yaml\n([\s\S]*?)```/.exec(format)![1]!;

const reads = (text: string): boolean => {
  try {
    parseMindMap(text);
    return true;
  } catch {
    return false;
  }
};

const HEAD = { kind: 'mindmap', version: 1, name: 'A' };
const ROOT = { id: 'r', text: 'R' };
const MAP = { ...HEAD, root: ROOT };
const withRoot = (fields: object) => ({ ...HEAD, root: { ...ROOT, ...fields } });
const withChild = (fields: object) => withRoot({ children: [{ id: 'c', text: 'C', ...fields }] });

describe('the JSON Schema of mind maps', () => {
  it('has the fields of the reader', () => {
    const { $defs, properties } = schema;
    expect(Object.keys(properties)).toEqual(['$schema', ...FIELDS.diagram]);
    expect(Object.keys($defs.node.properties)).toEqual(FIELDS.node);
  });

  it('has the values of the reader', () => {
    expect(schema.$defs.node.properties.color.anyOf[0]!.enum).toEqual(NODE_COLORS);
  });

  it('has its address on the site as $id', () => {
    expect(schema.$id).toBe('https://gravionlabs.github.io/cartouche/schemas/mindmap.schema.json');
  });

  it('accepts the sample of the description', () => {
    expect(validate(readYaml(sample))).toBe(true);
  });

  it.each<[string, object]>([
    ['the head and a root', MAP],
    ['a $schema', { ...MAP, $schema: 'x' }],
    ['an empty description', { ...MAP, description: '' }],
    ['a color', withRoot({ color: '#AbCdEf' })],
    ['empty children', withRoot({ children: [] })],
    ['nested children', withChild({ children: [{ id: 'd', text: 'D' }] })],
  ])('and the reader both accept %s', (_what, document) => {
    expect(validate(document)).toBe(true);
    expect(reads(JSON.stringify(document))).toBe(true);
  });

  it.each<[string, object]>([
    ['no kind', { version: 1, name: 'A', root: ROOT }],
    ['another version', { ...MAP, version: 2 }],
    ['an empty name', { ...MAP, name: '' }],
    ['no root', HEAD],
    ['a null root', { ...HEAD, root: null }],
    ['an unknown field', { ...MAP, direction: 'left-right' }],
    ['a root without id', withRoot({ id: undefined })],
    ['a root with an empty text', withRoot({ text: '' })],
    ['a number as text', withRoot({ text: 1 })],
    ['a short color', withRoot({ color: '#fff' })],
    ['null for children', withRoot({ children: null })],
    ['a child without text', withChild({ text: undefined })],
    ['a position of a child', withChild({ position: { x: 0, y: 0 } })],
    ['a folded child', withChild({ folded: true })],
  ])('and the reader both refuse %s', (_what, document) => {
    const json = JSON.stringify(document);
    expect(validate(JSON.parse(json))).toBe(false);
    expect(reads(json)).toBe(false);
  });

  // What a schema cannot say: it looks at one node at a time.
  it('cannot refuse an id used twice, which the reader does', () => {
    const document = withChild({ id: 'r' });
    expect(validate(document)).toBe(true);
    expect(reads(JSON.stringify(document))).toBe(false);
  });
});
