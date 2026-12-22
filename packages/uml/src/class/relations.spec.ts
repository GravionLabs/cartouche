import { describe, expect, it } from 'vitest';
import { layoutClassDiagram } from './layout';
import { parseClassDiagram } from './parse';
import { drawClassRelations } from './relations';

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
