import { overlaps } from '@gravionlabs/cartouche-format';
import { describe, expect, it } from 'vitest';
import { copyDeploymentElements, pasteDeploymentElements } from './clipboard';
import { layoutDeploymentDiagram } from './layout';
import { parseDeploymentDiagram } from './parse';
import { serializeDeploymentDiagram } from './serialize';

const diagram = parseDeploymentDiagram(`kind: deployment-diagram
version: 1
name: Shop
elements:
  - id: cluster
    name: Cluster
  - id: server
    name: Server
    stereotype: device
    description: Takes orders
    color: blue
    parent: cluster
  - id: orders
    type: artifact
    name: orders.jar
    parent: server
    position: { x: 80, y: 160 }
  - id: config
    type: artifact
    name: orders.yaml
    parent: cluster
    position: { x: 400, y: 80 }
  - { id: database, name: Database, position: { x: 900, y: 80 } }
relations:
  - { id: reads, kind: depends-on, from: orders, to: config, label: YAML }
  - { id: tcp, kind: communication-path, from: server, to: database }
`);

const element = (d: typeof diagram, id: string) => d.elements.find((e) => e.id === id)!;

describe('copying a part of a deployment diagram', () => {
  it('takes a node with what lies in it and the relations among them', () => {
    const copy = copyDeploymentElements(diagram, ['cluster'])!;

    expect(copy.elements.map((e) => [e.id, e.parent])).toEqual([
      ['cluster', undefined],
      ['server', 'cluster'],
      ['orders', 'server'],
      ['config', 'cluster'],
    ]);
    expect(copy.relations.map((r) => r.id)).toEqual(['reads']);
    expect(parseDeploymentDiagram(serializeDeploymentDiagram(copy))).toEqual(copy);
  });

  it('drops a parent that is not copied', () => {
    const copy = copyDeploymentElements(diagram, ['server'])!;

    expect(element(copy, 'server').parent).toBeUndefined();
    expect(element(copy, 'orders').parent).toBe('server');
  });

  it('takes nothing without a selected element', () => {
    expect(copyDeploymentElements(diagram, [])).toBeUndefined();
    expect(copyDeploymentElements(diagram, ['reads'])).toBeUndefined();
  });

  it('pastes under new ids, inside each other as they were', () => {
    const {
      diagram: next,
      ids,
      idOf,
    } = pasteDeploymentElements(diagram, copyDeploymentElements(diagram, ['cluster'])!);

    expect(ids).toHaveLength(5);
    expect(idOf.get('server')).toBe('server-2');
    expect(idOf.get('reads')).toBe(next.relations.at(-1)!.id);
    expect(new Set([...next.elements, ...next.relations].map((e) => e.id)).size).toBe(
      next.elements.length + next.relations.length,
    );
    expect(element(next, 'server-2')).toMatchObject({
      parent: 'cluster-2',
      stereotype: 'device',
      description: 'Takes orders',
      color: 'blue',
    });
    const [cluster, server, orders, config] = ids;
    expect(element(next, orders!)).toMatchObject({ type: 'artifact', parent: server });
    expect(element(next, config!).parent).toBe(cluster);
    expect(next.relations.at(-1)).toMatchObject({
      kind: 'depends-on',
      from: orders,
      to: config,
      label: 'YAML',
    });
    expect(next.elements.slice(0, diagram.elements.length)).toEqual(diagram.elements);
    const { elements } = layoutDeploymentDiagram(next);
    for (const other of ['cluster', 'database']) {
      expect(overlaps(elements.get(cluster!)!, elements.get(other)!)).toBe(false);
    }
  });

  it('pastes into another diagram around the middle of the view', () => {
    const empty = parseDeploymentDiagram('kind: deployment-diagram\nversion: 1\nname: Empty\n');

    const { diagram: next, ids } = pasteDeploymentElements(
      empty,
      copyDeploymentElements(diagram, ['database'])!,
      { x: 500, y: 500 },
    );

    expect(ids).toEqual(['database']);
    const rect = layoutDeploymentDiagram(next).elements.get('database')!;
    expect(rect.x + rect.width / 2).toBeCloseTo(500, -1);
    expect(rect.y + rect.height / 2).toBeCloseTo(500, -1);
  });
});
