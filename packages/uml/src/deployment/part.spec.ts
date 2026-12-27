import { describe, expect, it } from 'vitest';
import { deploymentDiagramKind } from './kind';
import { layoutDeploymentDiagram } from './layout';
import { parseDeploymentDiagram } from './parse';
import { renderDeploymentDiagramSvg } from './svg';

const diagram = parseDeploymentDiagram(`kind: deployment-diagram
version: 1
name: Shop
description: All of it.
elements:
  - { id: cluster, name: Cluster }
  - { id: orders, type: artifact, name: orders.jar, parent: cluster }
  - { id: stock, type: artifact, name: stock.jar, parent: cluster }
  - { id: db, name: Database }
relations:
  - { id: uses, kind: depends-on, from: orders, to: stock }
  - { id: stores, kind: communication-path, from: cluster, to: db }
`);
const part = (ids: string[]) => deploymentDiagramKind.part!(diagram, ids);
const drawn = layoutDeploymentDiagram(diagram).elements;

describe('the part of a deployment diagram', () => {
  it('has the selected elements, those around them and the relations between them', () => {
    const before = JSON.stringify(diagram);
    const result = part(['orders', 'db'])!;

    expect(result.elements.map((e) => [e.id, e.parent])).toEqual([
      ['cluster', undefined],
      ['orders', 'cluster'],
      ['db', undefined],
    ]);
    expect(result.relations).toEqual([]);
    expect(result.description).toBeUndefined();
    expect(JSON.stringify(diagram)).toBe(before);
    const { elements } = layoutDeploymentDiagram(result);
    for (const id of ['orders', 'db']) expect(elements.get(id)).toEqual(drawn.get(id));
    expect(renderDeploymentDiagramSvg(result)).toContain('orders.jar');
  });

  it('takes what is inside a selected element', () => {
    const result = part(['cluster'])!;

    expect(result.elements.map((e) => e.id)).toEqual(['cluster', 'orders', 'stock']);
    expect(result.relations.map((r) => r.id)).toEqual(['uses']);
    expect(layoutDeploymentDiagram(result).elements.get('cluster')).toEqual(drawn.get('cluster'));
  });

  it('is none without a selected element', () => {
    expect(part([])).toBeUndefined();
    expect(part(['uses', 'gone'])).toBeUndefined();
  });
});
