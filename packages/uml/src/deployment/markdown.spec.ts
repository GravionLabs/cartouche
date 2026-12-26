import {
  type DeploymentDiagram,
  deploymentDiagramKind,
  renderDeploymentDiagramMarkdown,
} from '@gravionlabs/cartouche-uml';
import { describe, expect, it } from 'vitest';

const options = { baseName: 'shop' };

const sample: DeploymentDiagram = {
  ...deploymentDiagramKind.create('Shop'),
  description: 'The shop',
  elements: [
    { id: 'c', type: 'node', name: 'Cluster', stereotype: 'device', description: 'In one region' },
    { id: 'o', type: 'artifact', name: 'orders.jar', parent: 'c' },
    { id: 'd', type: 'node', name: 'Database' },
  ],
  relations: [{ id: '1', kind: 'communication-path', from: 'c', to: 'd', label: 'TCP' }],
};

describe('renderDeploymentDiagramMarkdown', () => {
  it('writes a page with the picture and the tables', () => {
    expect(renderDeploymentDiagramMarkdown(sample, options)).toBe(
      `# Shop

The shop

![Shop: 2 nodes, 1 artifact and 1 communication path. In Cluster: orders.jar. A communication path joins Cluster and Database.](shop.svg)

## Elements

| Type | Name | Stereotype | Lies in | Description |
| :-- | :-- | :-- | :-- | :-- |
| node | Cluster | device |  | In one region |
| artifact | orders.jar |  | Cluster |  |
| node | Database |  |  |  |

## Relations

| From | Kind | To | Label |
| :-- | :-- | :-- | :-- |
| Cluster | communication-path | Database | TCP |
`,
    );
  });

  it('says so when there is nothing to list', () => {
    const page = renderDeploymentDiagramMarkdown(deploymentDiagramKind.create('A'), options);
    expect(page.match(/None\./g)).toHaveLength(2);
  });

  it('escapes special characters', () => {
    const name = 'a|b *c* <d> [e](f) #\ng';
    const escaped = 'a\\|b \\*c\\* \\<d\\> \\[e\\](f) \\# g';
    const page = renderDeploymentDiagramMarkdown(
      {
        ...deploymentDiagramKind.create(name),
        elements: [
          { id: 'n', type: 'node', name, stereotype: name, description: name },
          { id: 'a', type: 'artifact', name, parent: 'n' },
        ],
        relations: [{ id: '1', kind: 'depends-on', from: 'a', to: 'a', label: name }],
      },
      options,
    );
    expect(page).toContain(`| node | ${escaped} | ${escaped} |  | ${escaped} |`);
    expect(page).toContain(`| artifact | ${escaped} |  | ${escaped} |  |`);
    expect(page).toContain(`| ${escaped} | depends-on | ${escaped} | ${escaped} |`);
  });

  it('marks the unknown', () => {
    const page = renderDeploymentDiagramMarkdown(
      {
        ...deploymentDiagramKind.create('A'),
        elements: [{ id: 'a', type: 'artifact', name: 'A', parent: 'no_one' }],
        relations: [{ id: '1', kind: 'depends-on', from: 'gone', to: 'a' }],
      },
      options,
    );
    expect(page).toContain('| artifact | A |  | no\\_one (unknown) |  |');
    expect(page).toContain('| gone (unknown) | depends-on | A |  |');
  });

  it('is the content of the Markdown exporter', async () => {
    const exporter = deploymentDiagramKind.exporters.find((e) => e.id === 'markdown');
    expect(await exporter?.export(sample, options)).toEqual([
      {
        name: 'shop.md',
        mediaType: 'text/markdown',
        content: renderDeploymentDiagramMarkdown(sample, options),
      },
    ]);
  });
});
