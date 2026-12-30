import { describe, expect, it } from 'vitest';
import { readYaml, writeJson } from '@gravionlabs/cartouche-format';
import {
  type C4Diagram,
  c4DiagramKind,
  parseC4Diagram,
  serializeC4Diagram,
  serializeC4DiagramJson,
} from '@gravionlabs/cartouche-c4';
import format from '../../../docs/specs/c4-diagram-format.md?raw';

/** The sample of the description of the format. */
const sample = /```yaml\n([\s\S]*?)```/.exec(format)![1]!;

describe('serializeC4Diagram', () => {
  it('writes the sample of the description back byte for byte', () => {
    expect(serializeC4Diagram(parseC4Diagram(sample))).toBe(sample);
  });

  it('writes a new diagram with the head only', () => {
    expect(serializeC4Diagram(c4DiagramKind.create('New'))).toBe(
      'kind: c4-diagram\nversion: 1\nname: New\n',
    );
  });

  it('orders the keys and leaves out the type system', () => {
    const diagram: C4Diagram = {
      relations: [{ technology: 't', text: 'x', to: 's', from: 's', id: 'r' }],
      elements: [{ external: true, description: 'd', name: 'S', type: 'system', id: 's' }],
      name: 'A',
      version: 1,
      kind: 'c4-diagram',
    };
    expect(serializeC4Diagram(diagram)).toBe(
      'kind: c4-diagram\nversion: 1\nname: A\nelements:\n' +
        '  - id: s\n    name: S\n    external: true\n    description: d\n' +
        'relations:\n  - id: r\n    from: s\n    to: s\n    text: x\n    technology: t\n',
    );
  });

  it('leaves out what the reader would refuse and the defaults', () => {
    const diagram: C4Diagram = {
      ...c4DiagramKind.create('A'),
      elements: [
        {
          id: 'b',
          type: 'boundary',
          name: 'B',
          external: false,
          technology: 'x',
          shape: 'queue',
          position: { x: 1, y: 2 },
        },
        { id: 'c', type: 'container', name: 'C', parent: 'b', position: { x: 1.6, y: 2 } },
      ],
    };
    const written = serializeC4Diagram(diagram);
    expect(written).not.toContain('external');
    expect(parseC4Diagram(written).elements).toStrictEqual([
      { id: 'b', type: 'boundary', name: 'B' },
      { id: 'c', type: 'container', name: 'C', position: { x: 2, y: 2 }, parent: 'b' },
    ]);
  });

  it('writes the JSON copy with the fields of the file, which reads back', async () => {
    const model = parseC4Diagram(sample);
    const content = serializeC4DiagramJson(model);
    expect(content).toBe(writeJson(readYaml(sample) as object));
    expect(parseC4Diagram(content)).toStrictEqual(model);

    const exporter = c4DiagramKind.exporters.find((e) => e.id === 'json');
    expect(await exporter!.export(model, { baseName: 'shop' })).toEqual([
      { name: 'shop.c4.json', mediaType: 'application/json', content },
    ]);
  });
});

/** Elements `a` and `b` in `g`, joined by the line `l`. */
const ANNOTATED_ELEMENTS =
  'kind: c4-diagram\nversion: 1\nname: A\nelements:\n  - id: g\n    type: boundary\n    name: Group\n  - id: a\n    name: A\n    parent: g\n  - id: b\n    name: B\n    parent: g\nrelations:\n  - id: l\n    from: a\n    to: b\n    text: goes\n';
const NOTES =
  'annotations:\n  - id: on-element\n    type: note\n    text: About A\n    to: a\n  - id: on-line\n    type: note\n    text: About the line\n    to: l\n    color: red\n  - id: both\n    type: frame\n    name: Phase 1\n    around:\n      - a\n      - b\n';

describe('serializeC4Diagram and annotations', () => {
  it('writes them back as they were read, as YAML and JSON', () => {
    const text = ANNOTATED_ELEMENTS + NOTES;
    const model = parseC4Diagram(text);

    expect(serializeC4Diagram(model)).toBe(text);
    expect(parseC4Diagram(serializeC4DiagramJson(model))).toStrictEqual(model);
  });
});
