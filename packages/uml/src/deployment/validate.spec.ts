import {
  type DeploymentDiagram,
  deploymentDiagramKind,
  type DeploymentElement,
  type DeploymentRelation,
  validateDeploymentDiagram,
} from '@gravionlabs/cartouche-uml';
import { describe, expect, it } from 'vitest';

const node = (id: string, more: Partial<DeploymentElement> = {}): DeploymentElement => ({
  id,
  type: 'node',
  name: id,
  ...more,
});
const artifact = (id: string, more: Partial<DeploymentElement> = {}) =>
  node(id, { type: 'artifact', ...more });
const relation = (
  id: string,
  kind: DeploymentRelation['kind'],
  from: string,
  to: string,
): DeploymentRelation => ({ id, kind, from, to });

const check = (elements: DeploymentElement[], relations: DeploymentRelation[] = []) => {
  const diagram: DeploymentDiagram = { ...deploymentDiagramKind.create('A'), elements, relations };
  return validateDeploymentDiagram(diagram).map(
    (f) => `${f.severity} ${f.code} ${f.path.join('.')} ${f.elementId}`,
  );
};

describe('findings of a deployment diagram', () => {
  it('has none for a fine diagram', () => {
    expect(
      check(
        [
          node('n'),
          node('m', { parent: 'n' }),
          node('o'),
          artifact('a', { parent: 'm' }),
          artifact('b', { parent: 'o' }),
        ],
        [
          relation('p', 'communication-path', 'm', 'o'),
          relation('d', 'depends-on', 'a', 'b'),
          relation('back', 'depends-on', 'b', 'a'),
        ],
      ),
    ).toEqual([]);
  });

  it('names unknown ends and parents', () => {
    expect(check([node('a', { parent: 'x' })], [relation('r', 'depends-on', 'y', 'z')])).toEqual([
      'error unknown-element relations.0.from r',
      'error unknown-element relations.0.to r',
      'error unknown-parent elements.0.parent a',
    ]);
  });

  it('reports each circle of parents once', () => {
    expect(
      check([
        node('a', { parent: 'b' }),
        node('b', { parent: 'a' }),
        node('c', { parent: 'a' }),
        node('d', { parent: 'd' }),
      ]),
    ).toEqual(['error parent-cycle elements.0.parent a', 'error parent-cycle elements.3.parent d']);
  });

  it('refuses anything inside an artifact', () => {
    expect(
      check([artifact('a'), node('n', { parent: 'a' }), artifact('b', { parent: 'a' })]),
    ).toEqual([
      'error artifact-parent elements.1.parent n',
      'error artifact-parent elements.2.parent b',
    ]);
  });

  it('wants communication paths between nodes and dependencies between artifacts', () => {
    expect(
      check(
        [node('n'), artifact('a')],
        [
          relation('p', 'communication-path', 'n', 'a'),
          relation('q', 'communication-path', 'a', 'n'),
          relation('d', 'depends-on', 'a', 'n'),
          relation('e', 'depends-on', 'n', 'a'),
        ],
      ),
    ).toEqual([
      'error communication-path-with-artifact relations.0.to p',
      'error communication-path-with-artifact relations.1.from q',
      'warning duplicate-relation relations.1 q',
      'error depends-on-node relations.2.to d',
      'error depends-on-node relations.3.from e',
    ]);
  });

  it('refuses a relation of an element to itself', () => {
    expect(
      check(
        [node('n'), artifact('a')],
        [relation('p', 'communication-path', 'n', 'n'), relation('d', 'depends-on', 'a', 'a')],
      ),
    ).toEqual(['error self-relation relations.0 p', 'error self-relation relations.1 d']);
  });

  it('warns of the same name on the same level, whatever the type', () => {
    expect(
      check([
        node('n'),
        node('a', { name: 'A' }),
        artifact('b', { name: 'A' }),
        artifact('c', { name: 'A', parent: 'n' }),
      ]),
    ).toEqual(['warning duplicate-element-name elements.2.name b']);
  });

  it('warns of a repeated relation, a communication path also the other way round', () => {
    expect(
      check(
        [node('n'), node('m'), artifact('a'), artifact('b')],
        [
          relation('p', 'communication-path', 'n', 'm'),
          relation('q', 'communication-path', 'm', 'n'),
          relation('d', 'depends-on', 'a', 'b'),
          { ...relation('e', 'depends-on', 'a', 'b'), label: 'other' },
        ],
      ),
    ).toEqual([
      'warning duplicate-relation relations.1 q',
      'warning duplicate-relation relations.3 e',
    ]);
  });

  it('is what the kind reports', () => {
    expect(deploymentDiagramKind).toHaveProperty('validate', validateDeploymentDiagram);
  });
});
