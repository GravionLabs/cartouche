import type { Rect } from '@gravionlabs/cartouche-format';
import { describe, expect, it } from 'vitest';
import { addEntity } from './edits';
import { layoutErDiagram } from './layout';
import { drawErRelationships } from './relations';
import { validateErDiagram } from './validate';
import { erDiagramViewKind as kind } from './view-kind';

const PLAIN = `kind: er-diagram
version: 1
name: Shop
entities:
  - id: customer
    name: Customer
    attributes:
      - name: id
        type: uuid
        key: true
  - id: order
    name: Order
    attributes:
      - name: id
        type: uuid
        key: true
relationships:
  - id: places
    from: customer
    to: order
    label: places
    cardinality:
      from: one
      to: zero-or-many
`;

const ANNOTATED = `${PLAIN}annotations:
  - id: why
    type: note
    text: Kept for ten years.
    to: order
  - id: how
    type: note
    text: At least none.
    to: places
  - id: sales
    type: frame
    name: Sales
    around:
      - customer
      - order
`;

const read = (text: string) => kind.parse(text).model;
const overlap = (a: Rect, b: Rect) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

describe('notes and frames of an entity-relationship diagram', () => {
  it('are written as they were read, as YAML and as JSON', async () => {
    const model = read(ANNOTATED);
    const json = kind.exporters.find(({ id }) => id === 'json')!;

    expect(kind.serialize(model)).toBe(ANNOTATED);
    expect(read(String((await json.export(model, { baseName: 'shop' }))[0]!.content))).toEqual(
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
    around: [order, order, gone]
`);

    expect(validateErDiagram(model).map(({ code }) => code)).toEqual([
      'unknown-note-target',
      'repeated-frame-element',
      'unknown-frame-element',
    ]);
  });

  it('are placed around the entities, which stay where they were', () => {
    const plain = kind.layout(read(PLAIN));
    const layout = kind.layout(read(ANNOTATED));
    const { notes, frames, lines } = layout.annotations!;

    for (const [id, rect] of plain.elements) expect(layout.elements.get(id)).toEqual(rect);
    expect([...lines.keys()]).toEqual(['why', 'how']);
    for (const note of notes.values()) {
      for (const id of ['customer', 'order']) {
        expect(overlap(note, plain.elements.get(id)!)).toBe(false);
      }
    }
    const frame = frames.get('sales')!.box;
    for (const id of ['customer', 'order']) {
      const entity = plain.elements.get(id)!;
      expect(frame.x).toBeLessThan(entity.x);
      expect(frame.y + frame.height).toBeGreaterThan(entity.y + entity.height);
    }
    expect(kind.pathOf(read(ANNOTATED), 'sales')).toEqual(['annotations', 2]);
    expect(kind.elementAt(read(ANNOTATED), ['annotations', 0])).toBe('why');
  });

  it('cover no label of a relationship with a note', () => {
    const model =
      read(`${PLAIN.replace('label: places', 'label: has placed over all the years')}annotations:
  - id: how
    type: note
    text: At least none.
    to: places
`);
    const layout = layoutErDiagram(model);
    const { texts } = drawErRelationships(model, layout);

    expect(texts).toHaveLength(1);
    expect(overlap(layout.annotations!.notes.get('how')!, texts[0]!.box)).toBe(false);
  });

  it('cover no sign at the end of a relationship with a note', () => {
    // Two relationships side by side and a loop leave the signs in the way of the nearest place.
    const model = read(`kind: er-diagram
version: 1
name: Shop
direction: left-right
entities:
  - id: customer
    name: Customer
  - id: order
    name: Order
relationships:
  - id: places
    from: customer
    to: order
    cardinality:
      from: one
      to: zero-or-many
  - id: pays
    from: customer
    to: order
    cardinality:
      from: one
      to: zero-or-many
  - id: follows
    from: order
    to: order
    cardinality:
      from: one
      to: zero-or-many
annotations:
  - id: how
    type: note
    text: No.
    to: places
`);
    const layout = layoutErDiagram(model);
    const { signs } = drawErRelationships(model, layout);
    const note = layout.annotations!.notes.get('how')!;

    expect(signs).toHaveLength(6);
    for (const sign of signs) expect(overlap(note, sign)).toBe(false);
  });

  it('are drawn in the picture and counted in its text alternative', () => {
    const svg = kind.svg(read(ANNOTATED), {});

    expect(svg).toContain('>Kept for ten years.</text>');
    expect(svg).toContain('>Sales</text>');
    expect(svg).toContain('2 notes and 1 frame.');
    expect(kind.svg(read(PLAIN), {})).not.toContain('1 frame.');
  });

  it('keep their ids when a removed relationship has the same one', () => {
    const to = read(`${PLAIN}annotations:
  - id: gone
    type: note
    text: No refunds.
    to: order
`);
    const from = read(`${PLAIN}  - id: gone
    from: order
    to: customer
    cardinality:
      from: one
      to: one
`);

    expect(kind.diffSvg!(from, to, {})).toContain('>No refunds.</text>');
  });

  it('leave their ids to them when a new entity is added', () => {
    const next = addEntity(read(ANNOTATED), { name: 'why' });

    expect(next.entities.at(-1)!.id).toBe('why-2');
  });
});
