import { describe, expect, it } from 'vitest';
import { layoutClassDiagram } from './layout';
import { parseClassDiagram } from './parse';
import { CLASS_MARKERS } from './markers';
import { CORNER, drawClassRelations } from './relations';

const diagram = parseClassDiagram(`kind: class-diagram
version: 1
name: Orders
classes:
  - { id: a, name: A, position: { x: 0, y: 0 } }
  - { id: b, name: B, position: { x: 400, y: 300 } }
relations:
  - { id: one, kind: association, from: a, to: b, label: uses, multiplicity: { from: "1" } }
  - { id: two, kind: dependency, from: a, to: b }
  - { id: lost, kind: dependency, from: a, to: nowhere }
`);

describe('drawing of relations', () => {
  const { relations, texts } = drawClassRelations(diagram, layoutClassDiagram(diagram));

  it('gives each relation between known classes a line of right angles of its own', () => {
    expect(relations.map(({ relation }) => relation.id)).toEqual(['one', 'two']);
    for (const { points } of relations) {
      points.slice(1).forEach((point, i) => {
        expect(point.x === points[i]!.x || point.y === points[i]!.y).toBe(true);
      });
    }
    expect(relations[0]!.points).not.toEqual(relations[1]!.points);
  });

  it('places the multiplicities and labels and says whose they are', () => {
    expect(texts.map(({ relationId, role, text }) => [relationId, role, text])).toEqual([
      ['one', 'from', '1'],
      ['one', 'label', 'uses'],
    ]);
    for (const { box } of texts) expect(box.width).toBeGreaterThan(0);
  });
});

describe('drawing of relations to a class far off', () => {
  it.each([1e9, 1e300])('draws them, at x = %s too', (x) => {
    const far = parseClassDiagram(`kind: class-diagram
version: 1
name: Far
classes:
  - { id: a, name: A, position: { x: 0, y: 0 } }
  - { id: b, name: B, position: { x: ${x}, y: 300 } }
relations:
  - { id: one, kind: composition, from: a, to: b, label: uses, multiplicity: { from: "1", to: "*" } }
`);
    const { relations, texts } = drawClassRelations(far, layoutClassDiagram(far));
    expect(relations).toHaveLength(1);
    expect(texts).toHaveLength(3);
  });
});

describe('drawing of navigable ends', () => {
  const draw = (navigable: string, position: string) => {
    const model = parseClassDiagram(`kind: class-diagram
version: 1
name: Orders
classes:
  - { id: a, name: A, position: { x: 0, y: 0 } }
  - { id: b, name: B, position: ${position} }
relations:
  - { id: r, kind: association, from: a, to: b${navigable}, label: uses,
      multiplicity: { from: "1", to: "0..*" } }
`);
    return drawClassRelations(model, layoutClassDiagram(model));
  };

  it.each(['{ x: 400, y: 0 }', '{ x: 0, y: 300 }', '{ x: 400, y: 300 }'])(
    'keeps a straight piece and the texts clear of both heads, b at %s',
    (position) => {
      const { relations, texts } = draw(', navigable: both', position);
      const { points } = relations[0]!;
      for (const [tip, next] of [
        [points[0]!, points[1]!],
        [points.at(-1)!, points.at(-2)!],
      ]) {
        const length = Math.abs(next!.x - tip!.x) + Math.abs(next!.y - tip!.y);
        expect(length).toBeGreaterThanOrEqual(CLASS_MARKERS.arrow.width + CORNER);
        // The head is 12 long and 12 wide, from its tip back along the line.
        const [dx, dy] = [Math.sign(next!.x - tip!.x), Math.sign(next!.y - tip!.y)];
        const head = {
          x: Math.min(tip!.x, tip!.x + dx * 12) - (dx ? 0 : 6),
          y: Math.min(tip!.y, tip!.y + dy * 12) - (dy ? 0 : 6),
          width: 12,
          height: 12,
        };
        for (const { text, box } of texts) {
          const apart =
            box.x + box.width <= head.x ||
            head.x + head.width <= box.x ||
            box.y + box.height <= head.y ||
            head.y + head.height <= box.y;
          expect({ text, apart }).toEqual({ text, apart: true });
        }
      }
    },
  );
});

describe('navigable ends of classes close to each other', () => {
  it('get room for their heads where there is place for it', () => {
    const model = parseClassDiagram(`kind: class-diagram
version: 1
name: Close
classes:
  - { id: a, name: A, position: { x: 0, y: 0 } }
  - { id: b, name: B, position: { x: 10, y: 80 } }
relations:
  - { id: r, kind: association, from: a, to: b, navigable: both }
  - { id: s, kind: association, from: a, to: b, navigable: both }
`);
    const { relations } = drawClassRelations(model, layoutClassDiagram(model));
    expect(relations).toHaveLength(2);
    for (const { points } of relations) {
      for (const [tip, next] of [
        [points[0]!, points[1]!],
        [points.at(-1)!, points.at(-2)!],
      ]) {
        const length = Math.abs(next!.x - tip!.x) + Math.abs(next!.y - tip!.y);
        expect(length).toBeGreaterThanOrEqual(CLASS_MARKERS.arrow.width + CORNER);
      }
    }
  });
});

describe('texts of navigable relations between classes close to each other', () => {
  it.each(['{ x: 0, y: 60 }', '{ x: 40, y: 90 }', '{ x: 220, y: 0 }'])(
    'cover no arrowhead, b at %s',
    (position) => {
      const relation = 'kind: association, from: a, to: b, navigable: both, label: uses it';
      const model = parseClassDiagram(`kind: class-diagram
version: 1
name: Close
classes:
  - { id: a, name: A, position: { x: 0, y: 0 } }
  - { id: b, name: B, position: ${position} }
relations:
  - { id: r, ${relation} }
  - { id: s, ${relation} }
`);
      const { relations, texts } = drawClassRelations(model, layoutClassDiagram(model));
      const { width, height } = CLASS_MARKERS.arrow;
      for (const { points } of relations) {
        for (const [tip, next] of [
          [points[0]!, points[1]!],
          [points.at(-1)!, points.at(-2)!],
        ]) {
          const [dx, dy] = [Math.sign(next!.x - tip!.x), Math.sign(next!.y - tip!.y)];
          const x = Math.min(tip!.x, tip!.x + dx * width) - (dx ? 0 : height / 2);
          const y = Math.min(tip!.y, tip!.y + dy * width) - (dy ? 0 : height / 2);
          for (const { box } of texts) {
            const apart =
              box.x + box.width <= x ||
              x + width <= box.x ||
              box.y + box.height <= y ||
              y + height <= box.y;
            expect(apart).toBe(true);
          }
        }
      }
    },
  );
});
