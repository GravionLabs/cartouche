import { describe, expect, it } from 'vitest';
import { readYaml, writeJson } from '@gravionlabs/cartouche-format';
import {
  type ComponentDiagram,
  componentDiagramKind,
  parseComponentDiagram,
  serializeComponentDiagram,
  serializeComponentDiagramJson,
} from '@gravionlabs/cartouche-uml';
import format from '../../../../docs/specs/component-diagram-format.md?raw';

/** The sample of the description of the format. */
const sample = /```yaml\n([\s\S]*?)```/.exec(format)![1]!;

describe('serializeComponentDiagram', () => {
  it('writes the sample of the description back byte for byte', () => {
    expect(serializeComponentDiagram(parseComponentDiagram(sample))).toBe(sample);
  });

  it('writes a new diagram with the head only', () => {
    expect(serializeComponentDiagram(componentDiagramKind.create('New'))).toBe(
      'kind: component-diagram\nversion: 1\nname: New\n',
    );
  });

  it('orders the keys and leaves out the type component', () => {
    const diagram: ComponentDiagram = {
      relations: [{ label: 'l', to: 'c', from: 'c', kind: 'depends-on', id: 'r' }],
      elements: [{ description: 'd', stereotype: 's', name: 'C', type: 'component', id: 'c' }],
      name: 'A',
      version: 1,
      kind: 'component-diagram',
    };
    expect(serializeComponentDiagram(diagram)).toBe(
      'kind: component-diagram\nversion: 1\nname: A\nelements:\n' +
        '  - id: c\n    name: C\n    stereotype: s\n    description: d\n' +
        'relations:\n  - id: r\n    kind: depends-on\n    from: c\n    to: c\n    label: l\n',
    );
  });

  it('leaves out what the reader would refuse', () => {
    const diagram: ComponentDiagram = {
      ...componentDiagramKind.create('A'),
      elements: [
        { id: 'p', type: 'package', name: 'P', stereotype: 's', position: { x: 1, y: 2 } },
        { id: 'c', type: 'component', name: 'C', parent: 'p', position: { x: 1.6, y: 2 } },
      ],
    };
    expect(parseComponentDiagram(serializeComponentDiagram(diagram)).elements).toStrictEqual([
      { id: 'p', type: 'package', name: 'P' },
      { id: 'c', type: 'component', name: 'C', position: { x: 2, y: 2 }, parent: 'p' },
    ]);
  });

  it('writes the JSON copy with the fields of the file, which reads back', async () => {
    const model = parseComponentDiagram(sample);
    const content = serializeComponentDiagramJson(model);
    expect(content).toBe(writeJson(readYaml(sample) as object));
    expect(parseComponentDiagram(content)).toStrictEqual(model);

    const exporter = componentDiagramKind.exporters.find((e) => e.id === 'json');
    expect(await exporter!.export(model, { baseName: 'shop' })).toEqual([
      { name: 'shop.uml.json', mediaType: 'application/json', content },
    ]);
  });
});
