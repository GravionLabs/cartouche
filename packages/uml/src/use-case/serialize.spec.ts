import { describe, expect, it } from 'vitest';
import { readYaml, writeJson } from '@gravionlabs/cartouche-format';
import {
  parseUseCaseDiagram,
  serializeUseCaseDiagram,
  serializeUseCaseDiagramJson,
  type UseCaseDiagram,
  useCaseDiagramKind,
} from '@gravionlabs/cartouche-uml';
import format from '../../../../docs/specs/use-case-diagram-format.md?raw';

/** The sample of the description of the format. */
const sample = /```yaml\n([\s\S]*?)```/.exec(format)![1]!;

describe('serializeUseCaseDiagram', () => {
  it('writes the sample of the description back byte for byte', () => {
    expect(serializeUseCaseDiagram(parseUseCaseDiagram(sample))).toBe(sample);
  });

  it('writes a new diagram with the head only', () => {
    expect(serializeUseCaseDiagram(useCaseDiagramKind.create('New'))).toBe(
      'kind: use-case-diagram\nversion: 1\nname: New\n',
    );
  });

  it('orders the keys and leaves out the type use-case', () => {
    const diagram: UseCaseDiagram = {
      relations: [{ label: 'l', to: 'u', from: 'a', kind: 'association', id: 'r' }],
      elements: [
        { description: 'd', stereotype: 's', name: 'A', type: 'actor', id: 'a' },
        { parent: 'x', name: 'U', type: 'use-case', id: 'u' },
      ],
      name: 'A',
      version: 1,
      kind: 'use-case-diagram',
    };
    expect(serializeUseCaseDiagram(diagram)).toBe(
      'kind: use-case-diagram\nversion: 1\nname: A\nelements:\n' +
        '  - id: a\n    type: actor\n    name: A\n    stereotype: s\n    description: d\n' +
        '  - id: u\n    name: U\n    parent: x\n' +
        'relations:\n  - id: r\n    kind: association\n    from: a\n    to: u\n    label: l\n',
    );
  });

  it('leaves out what the reader would refuse', () => {
    const diagram: UseCaseDiagram = {
      ...useCaseDiagramKind.create('A'),
      elements: [
        { id: 's', type: 'system', name: 'S', stereotype: 'x', position: { x: 1, y: 2 } },
        { id: 'u', type: 'use-case', name: 'U', parent: 's', position: { x: 1.6, y: 2 } },
      ],
    };
    expect(parseUseCaseDiagram(serializeUseCaseDiagram(diagram)).elements).toStrictEqual([
      { id: 's', type: 'system', name: 'S' },
      { id: 'u', type: 'use-case', name: 'U', position: { x: 2, y: 2 }, parent: 's' },
    ]);
  });

  it('writes the JSON copy with the fields of the file, which reads back', async () => {
    const model = parseUseCaseDiagram(sample);
    const content = serializeUseCaseDiagramJson(model);
    expect(content).toBe(writeJson(readYaml(sample) as object));
    expect(parseUseCaseDiagram(content)).toStrictEqual(model);
    expect(serializeUseCaseDiagramJson(parseUseCaseDiagram(content))).toBe(content);

    const exporter = useCaseDiagramKind.exporters.find((e) => e.id === 'json');
    expect(await exporter!.export(model, { baseName: 'shop' })).toEqual([
      { name: 'shop.uml.json', mediaType: 'application/json', content },
    ]);
  });
});
