import {
  renderStateDiagramMarkdown,
  stateDiagramKind,
  type StateDiagram,
} from '@gravionlabs/cartouche-uml';
import { describe, expect, it } from 'vitest';

const options = { baseName: 'orders' };

const sample: StateDiagram = {
  ...stateDiagramKind.create('Order'),
  states: [
    { id: 'start', type: 'initial' },
    { id: 'o', type: 'state', name: 'Open', entry: 'reserve', exit: 'release' },
    { id: 'u', type: 'state', name: 'Unpaid', parent: 'o', do: 'wait', description: 'No money' },
    { id: 'end', type: 'final', name: 'Done' },
  ],
  transitions: [
    { id: 't1', from: 'start', to: 'o' },
    { id: 't2', from: 'u', to: 'end', trigger: 'cancel', guard: 'allowed', action: 'log' },
  ],
};

describe('renderStateDiagramMarkdown', () => {
  it('writes a page with the picture, the states and the transitions', () => {
    const page = renderStateDiagramMarkdown(sample, options);
    expect(page).toMatch(
      /^# Order\n\n!\[Order: 2 states and 2 transitions\. In Open: Unpaid\.\]\(orders\.svg\)\n/,
    );
    expect(page).toContain('| State | Lies in | Entry | Do | Exit | Description |');
    expect(page).toContain('| (initial) |  |  |  |  |  |');
    expect(page).toContain('| Open |  | reserve |  | release |  |');
    expect(page).toContain('| Unpaid | Open |  | wait |  | No money |');
    expect(page).toContain('| From | To | Trigger | Guard | Action |');
    expect(page).toContain('| Unpaid | Done (final) | cancel | allowed | log |');
  });

  it('says so when there is nothing to list', () => {
    expect(renderStateDiagramMarkdown(stateDiagramKind.create('A'), options)).toBe(
      '# A\n\n![A: An empty state diagram.](orders.svg)\n\n## States\n\nNone.\n\n## Transitions\n\nNone.\n',
    );
  });

  it('escapes special characters', () => {
    const name = 'a|b *c* <d> [e](f) #\ng';
    const escaped = 'a\\|b \\*c\\* \\<d\\> \\[e\\](f) \\# g';
    const page = renderStateDiagramMarkdown(
      {
        ...stateDiagramKind.create(name),
        states: [{ id: 's', type: 'state', name, entry: name, do: name, exit: name }],
        transitions: [{ id: 't', from: 's', to: 's', trigger: name, guard: name, action: name }],
      },
      options,
    );
    expect(page).toContain(`| ${escaped} |  | ${escaped} | ${escaped} | ${escaped} |  |`);
    expect(page).toContain(`| ${Array(5).fill(escaped).join(' | ')} |`);
  });

  it('keeps the space at the end of the name of a pseudostate before its type', () => {
    const page = renderStateDiagramMarkdown(
      {
        ...stateDiagramKind.create('A'),
        states: [{ id: 'c', type: 'choice', name: 'Paid ' }],
        transitions: [{ id: 't', from: 'c', to: 'c' }],
      },
      options,
    );
    expect(page).toContain('| Paid  (choice) |  |  |  |  |  |');
    expect(page).toContain('| Paid  (choice) | Paid  (choice) |  |  |  |');
  });

  it('marks an unknown state', () => {
    const page = renderStateDiagramMarkdown(
      {
        ...stateDiagramKind.create('A'),
        states: [{ id: 's', type: 'state', name: 'S', parent: 'no_parent' }],
        transitions: [{ id: 't', from: 's', to: 'gone' }],
      },
      options,
    );
    expect(page).toContain('| S | no\\_parent (unknown) |');
    expect(page).toContain('| S | gone (unknown) |');
  });

  it('is the content of the Markdown exporter', async () => {
    const exporter = stateDiagramKind.exporters.find((e) => e.id === 'markdown');
    expect(await exporter?.export(sample, options)).toEqual([
      {
        name: 'orders.md',
        mediaType: 'text/markdown',
        content: renderStateDiagramMarkdown(sample, options),
      },
    ]);
  });
});
