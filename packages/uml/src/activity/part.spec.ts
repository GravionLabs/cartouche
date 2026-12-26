import { describe, expect, it } from 'vitest';
import { activityDiagramKind } from './kind';
import { layoutActivityDiagram } from './layout';
import { parseActivityDiagram } from './parse';
import { renderActivityDiagramSvg } from './svg';

const diagram = parseActivityDiagram(`kind: activity-diagram
version: 1
name: Order
description: All of it.
lanes:
  - { id: sales, name: Sales }
  - { id: stock, name: Stock }
  - { id: post, name: Post }
nodes:
  - { id: take, name: Take, lane: sales }
  - { id: split, type: fork, lane: sales }
  - { id: pick, name: Pick, lane: stock }
  - { id: bill, name: Bill, lane: sales }
  - { id: pack, name: Pack, lane: stock }
  - { id: note, name: Note, lane: sales }
  - { id: send, name: Send, lane: post }
flows:
  - { id: take-split, from: take, to: split }
  - { id: split-pick, from: split, to: pick }
  - { id: split-bill, from: split, to: bill }
  - { id: split-pack, from: split, to: pack }
  - { id: split-note, from: split, to: note }
  - { id: pick-send, from: pick, to: send }
`);
const part = (ids: string[]) => activityDiagramKind.part!(diagram, ids);
const drawn = layoutActivityDiagram(diagram).elements;

describe('the part of an activity diagram', () => {
  it('has the selected nodes where they are, their lanes and the flows between them', () => {
    const before = JSON.stringify(diagram);
    const result = part(['pick', 'send'])!;

    expect(result.nodes.map((n) => n.id)).toEqual(['pick', 'send']);
    expect(result.lanes?.map((l) => l.id)).toEqual(['stock', 'post']);
    expect(result.flows.map((f) => [f.from, f.to])).toEqual([['pick', 'send']]);
    expect(result.description).toBeUndefined();
    expect(JSON.stringify(diagram)).toBe(before);
    const { elements } = layoutActivityDiagram(result);
    for (const id of ['pick', 'send']) expect(elements.get(id)).toEqual(drawn.get(id));
    expect(renderActivityDiagramSvg(result)).toContain('Pick');
  });

  it('keeps the middle of a bar that gets shorter', () => {
    const { elements } = layoutActivityDiagram(part(['split'])!);
    const [before, after] = [drawn.get('split')!, elements.get('split')!];

    expect(after.width).toBeLessThan(before.width);
    expect(after.x + after.width / 2).toBe(before.x + before.width / 2);
    expect(after.y).toBe(before.y);
  });

  it('is none without a selected node', () => {
    expect(part([])).toBeUndefined();
    expect(part(['take-split', 'sales', 'gone'])).toBeUndefined();
  });
});
