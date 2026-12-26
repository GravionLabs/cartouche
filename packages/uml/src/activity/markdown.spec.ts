import {
  activityDiagramKind,
  renderActivityDiagramMarkdown,
  type ActivityDiagram,
} from '@gravionlabs/cartouche-uml';
import { describe, expect, it } from 'vitest';

const options = { baseName: 'orders' };

const sample: ActivityDiagram = {
  ...activityDiagramKind.create('Order'),
  nodes: [
    { id: 'start', type: 'initial' },
    { id: 'c', type: 'action', name: 'Check', description: 'Look at it' },
    { id: 'split', type: 'fork' },
  ],
  flows: [
    { id: 'f1', from: 'start', to: 'c' },
    { id: 'f2', from: 'c', to: 'split', guard: 'complete' },
  ],
};

describe('renderActivityDiagramMarkdown', () => {
  it('writes a page with the picture, the nodes and the flows', () => {
    expect(renderActivityDiagramMarkdown(sample, options)).toBe(
      `# Order

![Order: 1 action and 2 flows. After the start: Check. After Check: the fork \\[complete\\].](orders.svg)

## Nodes

| Type | Name | Description |
| :-- | :-- | :-- |
| initial | (start) |  |
| action | Check | Look at it |
| fork | (split) |  |

## Flows

| From | To | Guard |
| :-- | :-- | :-- |
| (initial start) | Check |  |
| Check | (fork split) | complete |
`,
    );
  });

  it('says so when there is nothing to list', () => {
    expect(renderActivityDiagramMarkdown(activityDiagramKind.create('A'), options)).toBe(
      '# A\n\n![A: An empty activity diagram.](orders.svg)\n\n## Nodes\n\nNone.\n\n## Flows\n\nNone.\n',
    );
  });

  it('escapes special characters', () => {
    const name = 'a|b *c* <d> [e](f) #\ng';
    const escaped = 'a\\|b \\*c\\* \\<d\\> \\[e\\](f) \\# g';
    const page = renderActivityDiagramMarkdown(
      {
        ...activityDiagramKind.create(name),
        nodes: [{ id: 'n', type: 'action', name, description: name }],
        flows: [{ id: 'f', from: 'n', to: 'n', guard: name }],
      },
      options,
    );
    expect(page).toContain(`| action | ${escaped} | ${escaped} |`);
    expect(page).toContain(`| ${escaped} | ${escaped} | ${escaped} |`);
  });

  it('names the lane of every node of a diagram with lanes', () => {
    const page = renderActivityDiagramMarkdown(
      {
        ...sample,
        lanes: [{ id: 'sales', name: 'Sales | *Team*' }],
        nodes: [
          { id: 'start', type: 'initial', lane: 'sales' },
          { id: 'c', type: 'action', name: 'Check', lane: 'no_one', description: 'Look at it' },
          { id: 'split', type: 'fork' },
        ],
      },
      options,
    );
    expect(page).toContain(`| Type | Name | Lane | Description |
| :-- | :-- | :-- | :-- |
| initial | (start) | Sales \\| \\*Team\\* |  |
| action | Check | no\\_one (unknown) | Look at it |
| fork | (split) |  |  |
`);
  });

  it('has no column for lanes when the list of lanes is empty', () => {
    expect(renderActivityDiagramMarkdown({ ...sample, lanes: [] }, options)).toBe(
      renderActivityDiagramMarkdown(sample, options),
    );
  });

  it('marks an unknown node', () => {
    const page = renderActivityDiagramMarkdown(
      { ...activityDiagramKind.create('A'), flows: [{ id: 'f', from: 'no_one', to: 'gone' }] },
      options,
    );
    expect(page).toContain('| no\\_one (unknown) | gone (unknown) |  |');
  });

  it('is the content of the Markdown exporter', async () => {
    const exporter = activityDiagramKind.exporters.find((e) => e.id === 'markdown');
    expect(await exporter?.export(sample, options)).toEqual([
      {
        name: 'orders.md',
        mediaType: 'text/markdown',
        content: renderActivityDiagramMarkdown(sample, options),
      },
    ]);
  });
});
