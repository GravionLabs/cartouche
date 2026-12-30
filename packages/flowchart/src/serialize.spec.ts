import { describe, expect, it } from 'vitest';
import { readYaml, writeJson } from '@gravionlabs/cartouche-format';
import {
  type Flowchart,
  flowchartKind,
  parseFlowchart,
  serializeFlowchart,
  serializeFlowchartJson,
} from '@gravionlabs/cartouche-flowchart';
import format from '../../../docs/specs/flowchart-format.md?raw';

/** The sample of the description of the format. */
const sample = /```yaml\n([\s\S]*?)```/.exec(format)![1]!;

describe('serializeFlowchart', () => {
  it('writes the sample of the description back byte for byte', () => {
    expect(serializeFlowchart(parseFlowchart(sample))).toBe(sample);
  });

  it('writes a new flowchart with the head only', () => {
    expect(serializeFlowchart(flowchartKind.create('New'))).toBe(
      'kind: flowchart\nversion: 1\nname: New\n',
    );
  });

  it('orders the keys and leaves out the type node', () => {
    const flowchart: Flowchart = {
      lines: [
        { arrow: 'none', style: 'thick', text: 'x', to: 'g', from: 'n', id: 'l' },
        { to: 'n', from: 'g', id: 'm' },
      ],
      nodes: [
        { parent: 'g', color: 'red', text: 'N', shape: 'circle', type: 'node', id: 'n' },
        { text: 'G', type: 'group', id: 'g' },
      ],
      spacing: 'compact',
      direction: 'left-right',
      description: 'd',
      name: 'A',
      version: 1,
      kind: 'flowchart',
    };
    expect(serializeFlowchart(flowchart)).toBe(
      'kind: flowchart\nversion: 1\nname: A\ndescription: d\ndirection: left-right\nspacing: compact\nnodes:\n' +
        '  - id: n\n    shape: circle\n    text: N\n    color: red\n    parent: g\n' +
        '  - id: g\n    type: group\n    text: G\n' +
        'lines:\n  - id: l\n    from: n\n    to: g\n    text: x\n    style: thick\n    arrow: none\n' +
        '  - id: m\n    from: g\n    to: n\n',
    );
  });

  it('leaves out what the reader would refuse', () => {
    const flowchart: Flowchart = {
      ...flowchartKind.create('A'),
      nodes: [
        { id: 'g', type: 'group', shape: 'database', text: 'G', position: { x: 1, y: 2 } },
        { id: 'n', type: 'node', text: 'N', position: { x: 1.6, y: 2 }, parent: 'g' },
      ],
    };
    expect(parseFlowchart(serializeFlowchart(flowchart)).nodes).toStrictEqual([
      { id: 'g', type: 'group', text: 'G' },
      { id: 'n', type: 'node', text: 'N', position: { x: 2, y: 2 }, parent: 'g' },
    ]);
  });

  it('writes the JSON copy with the fields of the file, which reads back', async () => {
    const model = parseFlowchart(sample);
    const content = serializeFlowchartJson(model);
    expect(content).toBe(writeJson(readYaml(sample) as object));
    expect(parseFlowchart(content)).toStrictEqual(model);

    const exporter = flowchartKind.exporters.find((e) => e.id === 'json');
    expect(await exporter!.export(model, { baseName: 'order' })).toEqual([
      { name: 'order.flow.json', mediaType: 'application/json', content },
    ]);
  });
});

/** Elements `a` and `b` in `g`, joined by the line `l`. */
const ANNOTATED_ELEMENTS =
  'kind: flowchart\nversion: 1\nname: A\nnodes:\n  - id: g\n    type: group\n    text: Group\n  - id: a\n    text: A\n    parent: g\n  - id: b\n    text: B\n    parent: g\nlines:\n  - id: l\n    from: a\n    to: b\n    text: goes\n';
const NOTES =
  'annotations:\n  - id: on-element\n    type: note\n    text: About A\n    to: a\n  - id: on-line\n    type: note\n    text: About the line\n    to: l\n    color: red\n  - id: both\n    type: frame\n    name: Phase 1\n    around:\n      - a\n      - b\n';

describe('serializeFlowchart and annotations', () => {
  it('writes them back as they were read, as YAML and JSON', () => {
    const text = ANNOTATED_ELEMENTS + NOTES;
    const model = parseFlowchart(text);

    expect(serializeFlowchart(model)).toBe(text);
    expect(parseFlowchart(serializeFlowchartJson(model))).toStrictEqual(model);
  });
});
