import { describe, expect, it } from 'vitest';
import {
  type UseCaseDiagram,
  useCaseDiagramKind,
  type UseCaseElement,
  type UseCaseRelation,
  validateUseCaseDiagram,
} from '@gravionlabs/cartouche-uml';

const useCase = (id: string, more: Partial<UseCaseElement> = {}): UseCaseElement => ({
  id,
  type: 'use-case',
  name: id,
  ...more,
});
const actor = (id: string, more: Partial<UseCaseElement> = {}) =>
  useCase(id, { type: 'actor', ...more });
const system = (id: string, more: Partial<UseCaseElement> = {}) =>
  useCase(id, { type: 'system', ...more });
const relation = (
  id: string,
  kind: UseCaseRelation['kind'],
  from: string,
  to: string,
): UseCaseRelation => ({ id, kind, from, to });

const diagramOf = (
  elements: UseCaseElement[],
  relations: UseCaseRelation[] = [],
): UseCaseDiagram => ({ ...useCaseDiagramKind.create!('A'), elements, relations });

const check = (elements: UseCaseElement[], relations: UseCaseRelation[] = []) =>
  validateUseCaseDiagram(diagramOf(elements, relations)).map(
    (f) => `${f.severity} ${f.code} ${f.path.join('.')} ${f.elementId}`,
  );

describe('findings of a use case diagram', () => {
  it('has none for a fine diagram, also with an empty system', () => {
    expect(
      check(
        [system('s'), system('t'), useCase('u', { parent: 's' }), useCase('v'), actor('a')],
        [
          relation('r', 'association', 'a', 'u'),
          relation('i', 'include', 'u', 'v'),
          relation('e', 'extend', 'v', 'u'),
        ],
      ),
    ).toEqual([]);
  });

  it('names unknown ends and parents', () => {
    expect(
      check([useCase('u', { parent: 'x' })], [relation('r', 'include', 'y', 'z')]).filter((f) =>
        f.startsWith('error'),
      ),
    ).toEqual([
      'error unknown-element relations.0.from r',
      'error unknown-element relations.0.to r',
      'error unknown-parent elements.0.parent u',
    ]);
  });

  it('lets only use cases lie, and only in systems', () => {
    expect(
      check(
        [
          system('s'),
          useCase('u'),
          useCase('v', { parent: 'u' }),
          actor('a', { parent: 's' }),
          system('t', { parent: 's' }),
        ],
        [relation('r', 'association', 'a', 'u'), relation('i', 'include', 'u', 'v')],
      ),
    ).toEqual([
      'error parent-not-system elements.2.parent v',
      'error only-use-case-in-system elements.3.parent a',
      'error only-use-case-in-system elements.4.parent t',
    ]);
  });

  it('refuses relations with itself, with systems and between the wrong types', () => {
    expect(
      check(
        [system('s'), useCase('u'), useCase('v'), actor('a'), actor('b')],
        [
          relation('self', 'include', 'u', 'u'),
          relation('sys', 'association', 'a', 's'),
          relation('uu', 'association', 'u', 'v'),
          relation('aa', 'association', 'a', 'b'),
          relation('ai', 'include', 'a', 'u'),
          relation('ae', 'extend', 'u', 'a'),
          relation('g', 'generalization', 'a', 'v'),
          relation('gs', 'generalization', 's', 's'),
        ],
      ),
    ).toEqual([
      'error self-relation relations.0 self',
      'error system-relation relations.1.to sys',
      'error association-not-actor-and-use-case relations.2 uu',
      'error association-not-actor-and-use-case relations.3 aa',
      'error not-between-use-cases relations.4.from ai',
      'error not-between-use-cases relations.5.to ae',
      'error generalization-of-different-types relations.6 g',
      'error system-relation relations.7.from gs',
      'error system-relation relations.7.to gs',
      'error self-relation relations.7 gs',
    ]);
  });

  it('reports each knot of circles once, of include and of generalization', () => {
    const elements = ['a', 'b', 'c', 'd', 'e'].map((id) => useCase(id));
    const findings = validateUseCaseDiagram(
      diagramOf(elements, [
        relation('out', 'include', 'd', 'a'),
        relation('ab', 'include', 'a', 'b'),
        relation('bc', 'include', 'b', 'c'),
        relation('ca', 'include', 'c', 'a'),
        relation('ba', 'include', 'b', 'a'),
        relation('de', 'generalization', 'd', 'e'),
        relation('ed', 'generalization', 'e', 'd'),
        relation('x1', 'extend', 'a', 'e'),
        relation('x2', 'extend', 'e', 'a'),
      ]),
    );
    expect(findings.map((f) => `${f.code} ${f.elementId}`)).toEqual([
      'include-cycle ab',
      'generalization-cycle de',
    ]);
    expect(findings[0]!.message).toContain('a → b → a');
  });

  it('warns of use cases and actors without any relation', () => {
    expect(check([useCase('u'), actor('a'), system('s')])).toEqual([
      'warning unused-use-case elements.0 u',
      'warning unused-actor elements.1 a',
    ]);
  });

  it('warns of the same name for the same type and parent', () => {
    expect(
      check([
        system('s', { name: 'A' }),
        system('t', { name: 'A' }),
        system('o'),
        system('p', { name: 'A', parent: 'o' }),
      ]).filter((f) => f.includes('duplicate')),
    ).toEqual(['warning duplicate-element-name elements.1.name t']);
  });

  it('warns of a second relation of a kind, an association in either direction', () => {
    expect(
      check(
        [useCase('u'), useCase('v'), actor('a')],
        [
          relation('r', 'association', 'a', 'u'),
          relation('s', 'association', 'u', 'a'),
          relation('t', 'extend', 'u', 'v'),
          relation('back', 'extend', 'v', 'u'),
          relation('again', 'extend', 'u', 'v'),
        ],
      ),
    ).toEqual([
      'warning duplicate-relation relations.1 s',
      'warning duplicate-relation relations.4 again',
    ]);
  });

  it('is what the kind reports', () => {
    const diagram = diagramOf([useCase('u')]);
    expect(useCaseDiagramKind.validate(diagram)).toEqual(validateUseCaseDiagram(diagram));
  });
});
