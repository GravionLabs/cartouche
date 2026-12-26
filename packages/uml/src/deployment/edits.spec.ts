import {
  addDeploymentElement,
  addDeploymentRelation,
  allowedDeploymentParents,
  changeDeploymentElement,
  changeDeploymentRelation,
  clearDeploymentPositions,
  type DeploymentDiagram,
  deploymentDiagramKind,
  moveDeploymentElement,
  moveDeploymentRelation,
  removeDeploymentElement,
  removeDeploymentRelation,
  setDeploymentDirection,
  setDeploymentParent,
  setDeploymentSpacing,
} from '@gravionlabs/cartouche-uml';
import { describe, expect, it } from 'vitest';

const at = (x: number, y: number) => ({ x, y });

/** `cloud` holds `server`, which holds `app`; `server` talks to `db`, `app` depends on `lib`. */
const diagram: DeploymentDiagram = {
  ...deploymentDiagramKind.create('Shop'),
  elements: [
    { id: 'cloud', type: 'node', name: 'Cloud' },
    { id: 'server', type: 'node', name: 'Server', stereotype: 'device', parent: 'cloud' },
    { id: 'app', type: 'artifact', name: 'app.jar', parent: 'server', position: at(10, 20) },
    { id: 'db', type: 'node', name: 'Database', position: at(0, 0) },
    { id: 'lib', type: 'artifact', name: 'lib.jar', position: at(100, 100) },
  ],
  relations: [
    { id: 'tcp', kind: 'communication-path', from: 'server', to: 'db' },
    { id: 'uses', kind: 'depends-on', from: 'app', to: 'lib' },
  ],
};
const get = (d: DeploymentDiagram, id: string) => d.elements.find((e) => e.id === id);
const ids = (d: DeploymentDiagram) => d.elements.map((e) => e.id);

describe('edits of a deployment diagram', () => {
  it('adds elements with readable and unique ids', () => {
    let next = addDeploymentElement(diagram, { name: 'Ärger & Co.' });
    expect(next.elements.at(-1)).toEqual({ id: 'arger-co', type: 'node', name: 'Ärger & Co.' });
    next = addDeploymentElement(next, { name: 'Lib', type: 'artifact', stereotype: 'x' });
    expect(next.elements.at(-1)).toEqual({ id: 'lib-2', type: 'artifact', name: 'Lib' });
    next = addDeploymentElement(next, { name: '!', type: 'artifact' });
    expect(next.elements.at(-1)!.id).toBe('artifact');
  });

  it('adds an element into a node, which loses its position', () => {
    const next = addDeploymentElement(diagram, { name: 'Store', parent: 'db' });
    expect(get(next, 'store')!.parent).toBe('db');
    expect(get(next, 'db')!.position).toBeUndefined();
  });

  it('adds no element without name or in one that cannot hold it', () => {
    expect(addDeploymentElement(diagram, { name: '' })).toBe(diagram);
    expect(addDeploymentElement(diagram, { name: 'A', parent: 'x' })).toBe(diagram);
    expect(addDeploymentElement(diagram, { name: 'A', parent: 'app' })).toBe(diagram);
  });

  it('changes an element', () => {
    const next = changeDeploymentElement(diagram, 'server', { name: 'Host', color: 'red' });
    expect(get(next, 'server')).toMatchObject({ name: 'Host', color: 'red' });
    expect(next.relations).toBe(diagram.relations);
    expect(changeDeploymentElement(diagram, 'server', { name: '' })).toBe(diagram);
    expect(changeDeploymentElement(diagram, 'server', { name: 'Server' })).toBe(diagram);
    expect(changeDeploymentElement(diagram, 'app', { stereotype: 'x' })).toBe(diagram);
    expect(changeDeploymentElement(diagram, 'x', { name: 'A' })).toBe(diagram);
  });

  it('changes a type only where it fits, and drops what the new type cannot have', () => {
    expect(changeDeploymentElement(diagram, 'server', { type: 'artifact' })).toBe(diagram);

    const free = removeDeploymentElement(diagram, 'app');
    const next = changeDeploymentElement(free, 'server', { type: 'artifact' });
    expect(get(next, 'server')!.stereotype).toBeUndefined();
    expect(next.relations).toEqual([]);
    const node = changeDeploymentElement(diagram, 'lib', { type: 'node' });
    expect(node.relations.map((r) => r.id)).toEqual(['tcp']);
  });

  it('moves an element with those in it', () => {
    const next = moveDeploymentElement(diagram, 'cloud', at(5, 5));
    expect(get(next, 'app')!.position).toEqual(at(15, 25));
    expect(get(next, 'cloud')!.position).toBeUndefined();
    expect(get(next, 'server')!.position).toBeUndefined();
    expect(get(next, 'db')).toBe(get(diagram, 'db'));
  });

  it('moves an element without position from the place it is drawn at', () => {
    const free = clearDeploymentPositions(diagram);
    expect(free.elements.every((e) => e.position === undefined)).toBe(true);
    expect(clearDeploymentPositions(free)).toBe(free);
    const next = moveDeploymentElement(free, 'db', at(1.4, 2), new Map([['db', at(10, 10)]]));
    expect(get(next, 'db')!.position).toEqual(at(11, 12));
    expect(moveDeploymentElement(free, 'db', at(1, 1))).toBe(free);
    expect(moveDeploymentElement(diagram, 'db', at(0, 0))).toBe(diagram);
    expect(moveDeploymentElement(diagram, 'db', at(NaN, 0))).toBe(diagram);
    expect(moveDeploymentElement(diagram, 'x', at(1, 1))).toBe(diagram);
  });

  it('puts an element into a node and takes it out', () => {
    const inside = setDeploymentParent(diagram, 'app', 'db');
    expect(get(inside, 'app')).toMatchObject({ parent: 'db', position: at(10, 20) });
    expect(get(inside, 'db')!.position).toBeUndefined();
    expect(get(setDeploymentParent(inside, 'app', undefined), 'app')!.parent).toBeUndefined();
  });

  it('makes no circle and puts nothing into an artifact', () => {
    expect(setDeploymentParent(diagram, 'cloud', 'cloud')).toBe(diagram);
    expect(setDeploymentParent(diagram, 'cloud', 'server')).toBe(diagram);
    expect(setDeploymentParent(diagram, 'db', 'lib')).toBe(diagram);
    expect(setDeploymentParent(diagram, 'lib', 'x')).toBe(diagram);
    expect(setDeploymentParent(diagram, 'app', 'server')).toBe(diagram);
  });

  it('offers as parent what it accepts as one', () => {
    for (const { id } of diagram.elements) {
      const allowed = allowedDeploymentParents(diagram, id).map((e) => e.id);
      for (const parent of ids(diagram)) {
        const holds = get(diagram, id)!.parent === parent;
        const accepted = setDeploymentParent(diagram, id, parent) !== diagram;
        expect(allowed.includes(parent), `${id} in ${parent}`).toBe(accepted || holds);
      }
    }
    expect(allowedDeploymentParents(diagram, 'x')).toEqual([]);
  });

  it('removes an element with those in it and all their relations', () => {
    const next = removeDeploymentElement(diagram, 'cloud');
    expect(ids(next)).toEqual(['db', 'lib']);
    expect(next.relations).toEqual([]);
    expect(removeDeploymentElement(diagram, 'x')).toBe(diagram);
  });

  it('adds relations that the errors allow', () => {
    const next = addDeploymentRelation(diagram, {
      kind: 'communication-path',
      from: 'db',
      to: 'cloud',
      label: '',
    });
    expect(next.relations.at(-1)).toEqual({
      id: 'database-cloud',
      kind: 'communication-path',
      from: 'db',
      to: 'cloud',
    });
    for (const [kind, from, to] of [
      ['communication-path', 'db', 'app'],
      ['communication-path', 'db', 'db'],
      ['depends-on', 'app', 'db'],
      ['depends-on', 'app', 'app'],
      ['depends-on', 'app', 'x'],
    ] as const) {
      expect(addDeploymentRelation(diagram, { kind, from, to })).toBe(diagram);
    }
  });

  it('changes, moves and removes relations', () => {
    const labelled = changeDeploymentRelation(diagram, 'tcp', { label: 'TLS' });
    expect(labelled.relations[0]!.label).toBe('TLS');
    expect(changeDeploymentRelation(diagram, 'tcp', { to: 'cloud' }).relations[0]!.to).toBe(
      'cloud',
    );
    expect(changeDeploymentRelation(diagram, 'tcp', { kind: 'depends-on' })).toBe(diagram);
    expect(changeDeploymentRelation(diagram, 'tcp', { to: 'server' })).toBe(diagram);
    expect(changeDeploymentRelation(diagram, 'tcp', { to: 'x' })).toBe(diagram);
    expect(changeDeploymentRelation(diagram, 'uses', { to: 'db' })).toBe(diagram);
    expect(changeDeploymentRelation(diagram, 'uses', { to: '' })).toBe(diagram);
    expect(changeDeploymentRelation(diagram, 'x', { label: 'a' })).toBe(diagram);

    expect(moveDeploymentRelation(diagram, 'uses', 0).relations[0]!.id).toBe('uses');
    expect(moveDeploymentRelation(diagram, 'uses', 2)).toBe(diagram);
    expect(removeDeploymentRelation(diagram, 'uses').relations).toHaveLength(1);
    expect(removeDeploymentRelation(diagram, 'x')).toBe(diagram);
  });

  it('repairs a broken relation one end after the other', () => {
    const broken: DeploymentDiagram = {
      ...diagram,
      relations: [{ id: 'r', kind: 'depends-on', from: 'ghost', to: 'gone' }],
    };
    const half = changeDeploymentRelation(broken, 'r', { from: 'app' });
    expect(half.relations[0]).toMatchObject({ from: 'app', to: 'gone' });
    expect(changeDeploymentRelation(half, 'r', { to: 'lib' }).relations[0]!.to).toBe('lib');
  });

  it('sets direction and spacing', () => {
    const next = setDeploymentSpacing(setDeploymentDirection(diagram, 'left-right'), 'compact');
    expect(next).toMatchObject({ direction: 'left-right', spacing: 'compact' });
    expect(setDeploymentDirection(diagram, undefined)).toBe(diagram);
    expect(setDeploymentSpacing(next, 'compact')).toBe(next);
  });
});
