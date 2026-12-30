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

  it('keeps nodes in place in a lane whose name is wider than they are', () => {
    const whole = parseActivityDiagram(`kind: activity-diagram
version: 1
name: Returns
lanes:
  - { id: l0, name: Shipping and returns to the vendor }
  - { id: l1, name: Sales }
nodes:
  - { id: a, name: Do it, lane: l0, position: { x: 0, y: 0 } }
  - { id: b, name: Do it, lane: l0, position: { x: 50, y: 80 } }
  - { id: c, name: Do it, lane: l1, position: { x: 230, y: 160 } }
flows:
  - { id: b-c, from: b, to: c }
`);
    const all = layoutActivityDiagram(whole);
    const result = layoutActivityDiagram(activityDiagramKind.part!(whole, ['b', 'c'])!);

    for (const id of ['b', 'c']) expect(result.elements.get(id)).toEqual(all.elements.get(id));
    expect(result.lanes?.map(({ x, width }) => ({ x, width }))).toEqual(
      all.lanes?.map(({ x, width }) => ({ x, width })),
    );
  });

  it('reaches over a lane that is left out, in rows with a strip outside all lanes', () => {
    const whole = { ...diagram, direction: 'left-right' as const };
    const loose = {
      ...whole,
      nodes: whole.nodes.map((n) => (n.id === 'send' ? { ...n, lane: undefined } : n)),
    };
    const all = layoutActivityDiagram(loose);
    const result = layoutActivityDiagram(activityDiagramKind.part!(loose, ['take', 'send'])!);
    const [sales] = result.lanes!;

    for (const id of ['take', 'send'])
      expect(result.elements.get(id)).toEqual(all.elements.get(id));
    expect(sales!.y).toBe(all.lanes![0]!.y);
    expect(sales!.y + sales!.height).toBe(all.outside!.y);
    expect(result.outside?.height).toBe(all.outside!.height);
    expect(
      layoutActivityDiagram(activityDiagramKind.part!(loose, ['take'])!).outside,
    ).toBeUndefined();
  });

  it('is none without a selected node', () => {
    expect(part([])).toBeUndefined();
    expect(part(['take-split', 'sales', 'gone'])).toBeUndefined();
  });

  it('has the notes and frames that go with the selected nodes', () => {
    const annotated: typeof diagram = {
      ...diagram,
      annotations: [
        { id: 'n', type: 'note', text: 'At once', to: 'take-split' },
        { id: 'f', type: 'frame', around: ['pick', 'pack'] },
        { id: 'loose', type: 'note', text: 'Loose' },
      ],
    };
    const of = (ids: string[]) => activityDiagramKind.part!(annotated, ids);
    const annotations = (ids: string[]) => of(ids)?.annotations?.map(({ id }) => id);

    expect(annotations(['take', 'split'])).toEqual(['n']);
    expect(annotations(['pick'])).toBeUndefined();
    expect(annotations(['f'])).toEqual(['f']);
    expect(of(['f'])!.nodes.map(({ id }) => id)).toEqual(['pick', 'pack']);
    expect(renderActivityDiagramSvg(of(['loose'])!)).toContain('Loose');
  });
});
