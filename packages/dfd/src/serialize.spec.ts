import { describe, expect, it } from 'vitest';
import {
  type DataFlowDiagram,
  dataFlowDiagramKind,
  parseDataFlowDiagram,
  serializeDataFlowDiagram,
  serializeDataFlowDiagramJson,
} from '@gravionlabs/cartouche-dfd';
import format from '../../../docs/specs/data-flow-diagram-format.md?raw';
import shop from '../../../testdata/data-flow-diagram/shop.dfd.yaml?raw';

/** The sample of the description of the format. */
const sample = /```yaml\n([\s\S]*?)```/.exec(format)![1]!;

describe('serializeDataFlowDiagram', () => {
  it.each([
    ['the sample of the description', sample],
    ['a file with nested boundaries and every field', shop],
  ])('writes %s back byte for byte', (_what, text) => {
    expect(serializeDataFlowDiagram(parseDataFlowDiagram(text))).toBe(text);
  });

  it('writes a new diagram with the head only', () => {
    expect(serializeDataFlowDiagram(dataFlowDiagramKind.create('New'))).toBe(
      'kind: data-flow-diagram\nversion: 1\nname: New\n',
    );
  });

  it('orders the keys and leaves out the type process', () => {
    const diagram: DataFlowDiagram = {
      flows: [{ protocol: 'TLS', text: 'x', to: 'p', from: 's', id: 'f' }],
      elements: [
        { parent: 'b', color: 'red', description: 'd', name: 'P', type: 'process', id: 'p' },
        { name: 'S', type: 'store', id: 's' },
      ],
      name: 'A',
      version: 1,
      kind: 'data-flow-diagram',
    };
    expect(serializeDataFlowDiagram(diagram)).toBe(
      'kind: data-flow-diagram\nversion: 1\nname: A\nelements:\n' +
        '  - id: p\n    name: P\n    description: d\n    color: red\n    parent: b\n' +
        '  - id: s\n    type: store\n    name: S\n' +
        'flows:\n  - id: f\n    from: s\n    to: p\n    text: x\n    protocol: TLS\n',
    );
  });

  it('leaves out the position of a boundary that others lie in and rounds the others', () => {
    const written = serializeDataFlowDiagram({
      ...dataFlowDiagramKind.create('A'),
      elements: [
        { id: 'b', type: 'boundary', name: 'B', position: { x: 1, y: 2 } },
        { id: 'p', type: 'process', name: 'P', parent: 'b', position: { x: 1.6, y: 2 } },
      ],
    });
    expect(parseDataFlowDiagram(written).elements).toStrictEqual([
      { id: 'b', type: 'boundary', name: 'B' },
      { id: 'p', type: 'process', name: 'P', position: { x: 2, y: 2 }, parent: 'b' },
    ]);
  });
});

describe('serializeDataFlowDiagramJson', () => {
  it('writes the fields of the file as JSON', () => {
    const model = parseDataFlowDiagram(
      'kind: data-flow-diagram\nversion: 1\nname: A\nelements: [{id: s, type: store, name: S}]\n' +
        'flows: [{id: f, from: s, to: s, protocol: SQL}]',
    );
    const json = serializeDataFlowDiagramJson(model);
    expect(JSON.parse(json)).toStrictEqual({
      kind: 'data-flow-diagram',
      version: 1,
      name: 'A',
      elements: [{ id: 's', type: 'store', name: 'S' }],
      flows: [{ id: 'f', from: 's', to: 's', protocol: 'SQL' }],
    });
    expect(parseDataFlowDiagram(json)).toStrictEqual(model);
  });
});

/** Elements `a` and `b` in `g`, joined by the line `l`. */
const ANNOTATED_ELEMENTS =
  'kind: data-flow-diagram\nversion: 1\nname: A\nelements:\n  - id: g\n    type: boundary\n    name: Group\n  - id: a\n    name: A\n    parent: g\n  - id: b\n    name: B\n    parent: g\nflows:\n  - id: l\n    from: a\n    to: b\n    text: goes\n';
const NOTES =
  'annotations:\n  - id: on-element\n    type: note\n    text: About A\n    to: a\n  - id: on-line\n    type: note\n    text: About the line\n    to: l\n    color: red\n  - id: both\n    type: frame\n    name: Phase 1\n    around:\n      - a\n      - b\n';

describe('serializeDataFlowDiagram and annotations', () => {
  it('writes them back as they were read, as YAML and JSON', () => {
    const text = ANNOTATED_ELEMENTS + NOTES;
    const model = parseDataFlowDiagram(text);

    expect(serializeDataFlowDiagram(model)).toBe(text);
    expect(parseDataFlowDiagram(serializeDataFlowDiagramJson(model))).toStrictEqual(model);
  });
});
