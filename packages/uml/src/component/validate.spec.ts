import { describe, expect, it } from 'vitest';
import {
  type ComponentDiagram,
  componentDiagramKind,
  type ComponentElement,
  type ComponentRelation,
  validateComponentDiagram,
} from '@gravionlabs/cartouche-uml';

const component = (id: string, more: Partial<ComponentElement> = {}): ComponentElement => ({
  id,
  type: 'component',
  name: id,
  ...more,
});
const pack = (id: string, more: Partial<ComponentElement> = {}) =>
  component(id, { type: 'package', ...more });
const face = (id: string, more: Partial<ComponentElement> = {}) =>
  component(id, { type: 'interface', ...more });
const relation = (
  id: string,
  kind: ComponentRelation['kind'],
  from: string,
  to: string,
): ComponentRelation => ({ id, kind, from, to });

const check = (elements: ComponentElement[], relations: ComponentRelation[] = []) => {
  const diagram: ComponentDiagram = { ...componentDiagramKind.create('A'), elements, relations };
  return validateComponentDiagram(diagram).map(
    (f) => `${f.severity} ${f.code} ${f.path.join('.')} ${f.elementId}`,
  );
};

describe('findings of a component diagram', () => {
  it('has none for a fine diagram, also with an interface that nobody provides', () => {
    expect(
      check(
        [
          pack('p'),
          pack('q', { parent: 'p' }),
          component('a', { parent: 'q' }),
          component('b', { parent: 'a' }),
          face('i'),
        ],
        [relation('r', 'requires', 'a', 'i'), relation('d', 'depends-on', 'b', 'p')],
      ),
    ).toEqual([]);
  });

  it('names unknown ends and parents', () => {
    expect(check([component('a', { parent: 'x' })], [relation('r', 'requires', 'y', 'z')])).toEqual(
      [
        'error unknown-element relations.0.from r',
        'error unknown-element relations.0.to r',
        'error unknown-parent elements.0.parent a',
      ],
    );
  });

  it('reports each circle of parents once', () => {
    expect(
      check([
        component('a', { parent: 'b' }),
        component('b', { parent: 'a' }),
        component('c', { parent: 'a' }),
        component('d', { parent: 'd' }),
      ]),
    ).toEqual(['error parent-cycle elements.0.parent a', 'error parent-cycle elements.3.parent d']);
  });

  it('refuses elements in an interface and packages in a component', () => {
    expect(
      check(
        [face('i'), component('a', { parent: 'i' }), component('b'), pack('p', { parent: 'b' })],
        [relation('r', 'provides', 'b', 'i')],
      ),
    ).toEqual([
      'error interface-parent elements.1.parent a',
      'error package-in-component elements.3.parent p',
    ]);
  });

  it('wants provides and requires from a component to an interface', () => {
    expect(
      check(
        [component('a'), pack('p'), face('i')],
        [
          relation('r', 'provides', 'p', 'i'),
          relation('s', 'requires', 'a', 'p'),
          relation('t', 'requires', 'i', 'a'),
        ],
      ),
    ).toEqual([
      'error not-component-to-interface relations.0.from r',
      'error not-component-to-interface relations.1.to s',
      'error not-component-to-interface relations.2.from t',
      'error not-component-to-interface relations.2.to t',
    ]);
  });

  it('keeps depends-on away from interfaces and from itself', () => {
    expect(
      check(
        [component('a'), face('i')],
        [
          relation('r', 'depends-on', 'a', 'i'),
          relation('s', 'depends-on', 'i', 'a'),
          relation('t', 'depends-on', 'a', 'a'),
        ],
      ),
    ).toEqual([
      'error depends-on-interface relations.0.to r',
      'error depends-on-interface relations.1.from s',
      'error self-dependency relations.2 t',
    ]);
  });

  it('warns of an interface without any relation', () => {
    expect(check([face('i')])).toEqual(['warning unused-interface elements.0 i']);
  });

  it('warns of the same name for the same type and parent', () => {
    expect(
      check([
        pack('p'),
        component('a', { name: 'A' }),
        component('b', { name: 'A' }),
        component('c', { name: 'A', parent: 'p' }),
        pack('d', { name: 'A' }),
      ]),
    ).toEqual(['warning duplicate-element-name elements.2.name b']);
  });

  it('warns of a second relation of a kind between two elements', () => {
    expect(
      check(
        [component('a'), component('b')],
        [
          relation('r', 'depends-on', 'a', 'b'),
          relation('back', 'depends-on', 'b', 'a'),
          { ...relation('s', 'depends-on', 'a', 'b'), label: 'other' },
        ],
      ),
    ).toEqual(['warning duplicate-relation relations.2 s']);
  });

  it('warns once of a component that provides and requires the same interface', () => {
    expect(
      check(
        [component('a'), face('i')],
        [
          relation('r', 'provides', 'a', 'i'),
          relation('s', 'requires', 'a', 'i'),
          relation('t', 'provides', 'a', 'i'),
        ],
      ),
    ).toEqual([
      'warning provided-and-required relations.1 s',
      'warning duplicate-relation relations.2 t',
    ]);
  });
});
