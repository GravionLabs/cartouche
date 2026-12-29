import {
  deploymentDiagramKind,
  diffDeploymentDiagrams,
  parseDeploymentDiagram,
  serializeDeploymentDiagram,
} from '@gravionlabs/cartouche-uml';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { RUNS } from '../testing-arbitraries';
import { diagrams } from './arbitraries';

const diagram = (body: string) =>
  parseDeploymentDiagram(`kind: deployment-diagram\nversion: 1\nname: Shop\n${body}`);

const OLD = diagram(`elements:
  - { id: cluster, name: Cluster }
  - { id: api, type: artifact, name: api.jar, parent: cluster }
  - { id: web, type: artifact, name: web.war, position: { x: 0, y: 0 } }
  - { id: db, name: Database }
  - { id: gone, name: Gone }
relations:
  - { id: a, kind: depends-on, from: web, to: api }
  - { id: b, kind: communication-path, from: cluster, to: db }
  - { id: c, kind: communication-path, from: cluster, to: gone }
`);

describe('diffDeploymentDiagrams', () => {
  it('has no change for the same content in another order', () => {
    const turned = {
      ...OLD,
      elements: [...OLD.elements].reverse(),
      relations: [...OLD.relations].reverse(),
    };

    expect(diffDeploymentDiagrams(OLD, turned)).toEqual({ changes: [], positionsChanged: 0 });
  });

  it('reports elements and relations that were added, removed or changed', () => {
    const now = diagram(`direction: left-right
elements:
  - { id: cluster, name: Kubernetes, stereotype: cluster, color: teal }
  - { id: api, type: artifact, name: api.jar, description: REST, parent: cluster }
  - { id: web, type: artifact, name: web.war, position: { x: 0, y: 0 } }
  - { id: db, name: Database }
  - { id: cdn, name: CDN }
relations:
  - { id: a, kind: depends-on, from: web, to: api, label: calls }
  - { id: b, kind: communication-path, from: cluster, to: db }
  - { id: d, kind: communication-path, from: cdn, to: cluster }
`);

    expect(deploymentDiagramKind.diff!(OLD, now).changes).toEqual([
      {
        change: 'changed',
        element: 'diagram',
        name: 'Shop',
        fields: [{ field: 'direction', old: null, new: 'left-right' }],
      },
      { change: 'removed', element: 'node', name: 'Gone', id: 'gone' },
      { change: 'added', element: 'node', name: 'CDN', id: 'cdn' },
      {
        change: 'changed',
        element: 'node',
        name: 'Kubernetes',
        id: 'cluster',
        fields: [
          { field: 'name', old: 'Cluster', new: 'Kubernetes' },
          { field: 'stereotype', old: null, new: 'cluster' },
          { field: 'color', old: null, new: 'teal' },
        ],
      },
      {
        change: 'changed',
        element: 'artifact',
        name: 'api.jar',
        id: 'api',
        fields: [{ field: 'description', old: null, new: 'REST' }],
      },
      { change: 'removed', element: 'relation', name: 'Kubernetes → Gone', id: 'c' },
      { change: 'added', element: 'relation', name: 'CDN → Kubernetes', id: 'd' },
      {
        change: 'changed',
        element: 'relation',
        name: 'web.war → api.jar',
        id: 'a',
        fields: [{ field: 'label', old: null, new: 'calls' }],
      },
    ]);
  });

  it.each([
    ['out of', 'api', undefined, 'cluster'],
    ['into', 'web', 'db', undefined],
  ])('reports an element that moved %s a node as one change', (_, id, parent, was) => {
    const now = {
      ...OLD,
      elements: OLD.elements.map((e) => (e.id === id ? { ...e, parent } : e)),
    };

    expect(diffDeploymentDiagrams(OLD, now).changes).toEqual([
      expect.objectContaining({
        change: 'changed',
        id,
        fields: [{ field: 'parent', old: was ?? null, new: parent ?? null }],
      }),
    ]);
  });

  it('counts changed positions and lists them on request', () => {
    const now = {
      ...OLD,
      elements: OLD.elements.map((e) => (e.id === 'web' ? { ...e, position: { x: 40, y: 0 } } : e)),
    };

    expect(diffDeploymentDiagrams(OLD, now)).toEqual({ changes: [], positionsChanged: 1 });
    expect(diffDeploymentDiagrams(OLD, now, { positions: true }).changes).toEqual([
      {
        change: 'changed',
        element: 'artifact',
        name: 'web.war',
        id: 'web',
        fields: [{ field: 'position', old: { x: 0, y: 0 }, new: { x: 40, y: 0 } }],
      },
    ]);
  });

  it('finds no change between a diagram and itself', () => {
    fc.assert(
      fc.property(diagrams, (d) => {
        expect(
          diffDeploymentDiagrams(d, parseDeploymentDiagram(serializeDeploymentDiagram(d)), {
            positions: true,
          }),
        ).toEqual({ changes: [], positionsChanged: 0 });
      }),
      RUNS,
    );
  });
});
