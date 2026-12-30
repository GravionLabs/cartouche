import type { Rect } from '@gravionlabs/cartouche-format';
import { describe, expect, it } from 'vitest';
import { addActivityNode } from './edits';
import { drawActivityFlows } from './flows';
import { layoutActivityDiagram } from './layout';
import { validateActivityDiagram } from './validate';
import { activityDiagramKind as kind } from './kind';

const PLAIN = `kind: activity-diagram
version: 1
name: Order
lanes:
  - id: shop
    name: Shop
  - id: bank
    name: Bank
nodes:
  - id: start
    type: initial
    lane: shop
  - id: order
    name: Take order
    lane: shop
  - id: charge
    name: Charge card
    lane: bank
flows:
  - id: begins
    from: start
    to: order
  - id: asks
    from: order
    to: charge
    guard: in stock
`;

const ANNOTATED = `${PLAIN}annotations:
  - id: why
    type: note
    text: Only once per order.
    to: charge
  - id: how
    type: note
    text: Over the gateway.
    to: asks
  - id: money
    type: frame
    name: Money
    around:
      - order
      - charge
`;

const read = (text: string) => kind.parse(text).model;
const overlap = (a: Rect, b: Rect) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

describe('notes and frames of an activity diagram', () => {
  it('are written as they were read, as YAML and as JSON', async () => {
    const model = read(ANNOTATED);
    const json = kind.exporters.find(({ id }) => id === 'json')!;

    expect(kind.serialize(model)).toBe(ANNOTATED);
    expect(read(String((await json.export(model, { baseName: 'order' }))[0]!.content))).toEqual(
      model,
    );
  });

  it('report what they name and the diagram does not have', () => {
    const model = read(`${PLAIN}annotations:
  - id: lost
    type: note
    text: Lost
    to: gone
  - id: twice
    type: frame
    around: [shop, shop, gone]
`);

    const found = validateActivityDiagram(model).filter(({ path }) => path[0] === 'annotations');
    expect(found.map(({ code }) => code)).toEqual([
      'unknown-note-target',
      'repeated-frame-element',
      'unknown-frame-element',
    ]);
  });

  it('enclose nodes of two lanes with a frame and change no lane', () => {
    const plain = kind.layout(read(PLAIN));
    const layout = kind.layout(read(ANNOTATED));
    const frame = layout.annotations!.frames.get('money')!.box;

    expect(layout.lanes).toEqual(plain.lanes);
    for (const id of ['order', 'charge']) {
      const node = plain.elements.get(id)!;
      expect(layout.elements.get(id)).toEqual(node);
      expect(frame.x).toBeLessThan(node.x);
      expect(frame.y).toBeLessThan(node.y);
      expect(frame.x + frame.width).toBeGreaterThan(node.x + node.width);
      expect(frame.y + frame.height).toBeGreaterThan(node.y + node.height);
    }
  });

  it('cover no name of a lane with a note', () => {
    // More notes than there is room for beside the decision, so one looks for a place at the heading.
    const layout = kind.layout(
      read(`kind: activity-diagram
version: 1
name: Order
lanes:
  - id: shop
    name: Shop
  - id: bank
    name: Bank
nodes:
  - id: check
    type: decision
    lane: shop
annotations:
  - id: first
    type: note
    text: No.
    to: check
  - id: second
    type: note
    text: No.
    to: check
  - id: third
    type: note
    text: No.
    to: check
  - id: fourth
    type: note
    text: No.
    to: check
`),
    );

    expect(layout.annotations!.notes.size).toBe(4);
    for (const note of layout.annotations!.notes.values()) {
      for (const { heading } of layout.lanes!) expect(overlap(note, heading)).toBe(false);
    }
  });

  it('cover no node with a note', () => {
    // The second action stands where the note of the first one would go.
    const layout = kind.layout(
      read(`kind: activity-diagram
version: 1
name: Order
nodes:
  - id: order
    name: Take order
    position: { x: 0, y: 0 }
  - id: charge
    name: Charge card
    position: { x: 180, y: 0 }
annotations:
  - id: how
    type: note
    text: No.
    to: order
`),
    );
    const note = layout.annotations!.notes.get('how')!;

    for (const id of ['order', 'charge']) {
      expect(overlap(note, layout.elements.get(id)!)).toBe(false);
    }
  });

  it('cover no guard with a note', () => {
    const model = read(`kind: activity-diagram
version: 1
name: Order
nodes:
  - id: check
    type: decision
    name: In stock?
  - id: ship
    name: Ship it
flows:
  - id: yes
    from: check
    to: ship
    guard: all of the ordered goods are there
annotations:
  - id: how
    type: note
    text: Counted by the warehouse.
    to: yes
`);
    const layout = layoutActivityDiagram(model);
    const { guards } = drawActivityFlows(model, layout);

    expect(guards).toHaveLength(1);
    expect(overlap(layout.annotations!.notes.get('how')!, guards[0]!.box)).toBe(false);
  });

  it('cover no name of a decision with a note about its neighbour', () => {
    // The first note takes the free side of the action, so the second one is looked for near the name.
    const model = read(`kind: activity-diagram
version: 1
name: Order
nodes:
  - id: check
    type: decision
    name: Is everything in stock?
    position: { x: 0, y: 0 }
  - id: ship
    name: Ship it
    position: { x: 260, y: 0 }
flows:
  - id: back
    from: ship
    to: check
annotations:
  - id: first
    type: note
    text: No.
    to: ship
  - id: second
    type: note
    text: No.
    to: ship
`);
    const layout = layoutActivityDiagram(model);
    const { names } = drawActivityFlows(model, layout);

    expect(names).toHaveLength(1);
    for (const note of layout.annotations!.notes.values()) {
      expect(overlap(note, names[0]!.box)).toBe(false);
    }
  });

  it('may be about a lane', () => {
    const model = read(`${PLAIN}annotations:
  - id: team
    type: note
    text: The team of the bank.
    to: bank
`);

    expect([...kind.layout(model).annotations!.lines.keys()]).toEqual(['team']);
  });

  it('are drawn in the picture and counted in its text alternative', () => {
    const svg = kind.svg(read(ANNOTATED), {});

    expect(svg).toContain('>Only once per order.</text>');
    expect(svg).toContain('>Money</text>');
    expect(svg).toContain('2 notes and 1 frame.');
    expect(kind.svg(read(PLAIN), {})).not.toContain('1 frame.');
  });

  it('keep their ids when a removed flow has the same one', () => {
    const from = read(`${PLAIN}  - id: again
    from: charge
    to: order
`);
    const to = read(`${PLAIN}annotations:
  - id: again
    type: note
    text: No second try.
    to: charge
`);

    expect(kind.diffSvg!(from, to, {})).toContain('>No second try.</text>');
  });

  it('leave their ids to them when a new node is added', () => {
    const next = addActivityNode(read(ANNOTATED), { name: 'why' });

    expect(next.nodes.at(-1)!.id).toBe('why-2');
  });
});
