import { describe, expect, it } from 'vitest';
import { readYaml, writeJson } from '@gravionlabs/cartouche-format';
import {
  type DeploymentDiagram,
  deploymentDiagramKind,
  parseDeploymentDiagram,
  serializeDeploymentDiagram,
  serializeDeploymentDiagramJson,
} from '@gravionlabs/cartouche-uml';
import format from '../../../../docs/specs/deployment-diagram-format.md?raw';

/** The sample of the description of the format. */
const sample = /```yaml\n([\s\S]*?)```/.exec(format)![1]!;

describe('serializeDeploymentDiagram', () => {
  it('writes the sample of the description back byte for byte', () => {
    expect(serializeDeploymentDiagram(parseDeploymentDiagram(sample))).toBe(sample);
  });

  it('writes a new diagram with the head only', () => {
    expect(serializeDeploymentDiagram(deploymentDiagramKind.create('New'))).toBe(
      'kind: deployment-diagram\nversion: 1\nname: New\n',
    );
  });

  it('orders the keys and leaves out the type node', () => {
    const diagram: DeploymentDiagram = {
      relations: [{ label: 'l', to: 'n', from: 'n', kind: 'communication-path', id: 'r' }],
      elements: [
        { description: 'd', stereotype: 's', name: 'N', type: 'node', id: 'n' },
        { parent: 'n', name: 'A', type: 'artifact', id: 'a' },
      ],
      name: 'A',
      version: 1,
      kind: 'deployment-diagram',
    };
    expect(serializeDeploymentDiagram(diagram)).toBe(
      'kind: deployment-diagram\nversion: 1\nname: A\nelements:\n' +
        '  - id: n\n    name: N\n    stereotype: s\n    description: d\n' +
        '  - id: a\n    type: artifact\n    name: A\n    parent: n\n' +
        'relations:\n  - id: r\n    kind: communication-path\n    from: n\n    to: n\n    label: l\n',
    );
  });

  it('leaves out what the reader would refuse', () => {
    const diagram: DeploymentDiagram = {
      ...deploymentDiagramKind.create('A'),
      elements: [
        { id: 'n', type: 'node', name: 'N', position: { x: 1, y: 2 } },
        {
          id: 'a',
          type: 'artifact',
          name: 'A',
          stereotype: 's',
          parent: 'n',
          position: { x: 1.6, y: 2 },
        },
      ],
    };
    expect(parseDeploymentDiagram(serializeDeploymentDiagram(diagram)).elements).toStrictEqual([
      { id: 'n', type: 'node', name: 'N' },
      { id: 'a', type: 'artifact', name: 'A', position: { x: 2, y: 2 }, parent: 'n' },
    ]);
  });

  it('writes the JSON copy with the fields of the file, which reads back', async () => {
    const model = parseDeploymentDiagram(sample);
    const content = serializeDeploymentDiagramJson(model);
    expect(content).toBe(writeJson(readYaml(sample) as object));
    expect(parseDeploymentDiagram(content)).toStrictEqual(model);

    const exporter = deploymentDiagramKind.exporters.find((e) => e.id === 'json');
    expect(await exporter!.export(model, { baseName: 'shop' })).toEqual([
      { name: 'shop.uml.json', mediaType: 'application/json', content },
    ]);
  });
});
