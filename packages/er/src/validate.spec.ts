import { describe, expect, it } from 'vitest';
import { formatPath } from '@gravionlabs/cartouche-format';
import {
  type Attribute,
  type Entity,
  type ErDiagram,
  erDiagramKind,
  type Relationship,
  validateErDiagram,
} from '@gravionlabs/cartouche-er';

const key: Attribute = { name: 'id', type: '', key: true };

const entity = (id: string, more: Partial<Entity> = {}): Entity => ({
  id,
  name: id.toUpperCase(),
  attributes: [key],
  ...more,
});

const rel = (from: string, to: string): Relationship => ({
  id: `${from}-${to}`,
  from,
  to,
  cardinality: { from: 'one', to: 'many' },
});

const diagram = (parts: Partial<ErDiagram>): ErDiagram => ({
  ...erDiagramKind.create('A'),
  ...parts,
});

/** What the tests compare: everything but the message. */
const found = (parts: Partial<ErDiagram>) =>
  validateErDiagram(diagram(parts)).map(({ severity, code, elementId, path }) => ({
    severity,
    code,
    elementId,
    path: formatPath(path),
  }));

describe('validation of entity-relationship diagrams', () => {
  it('has nothing to say about a sound or an empty diagram', () => {
    expect(found({})).toEqual([]);
    expect(found({ entities: [entity('a'), entity('b')], relationships: [rel('a', 'b')] })).toEqual(
      [],
    );
  });

  it('reports each end that names no entity', () => {
    expect(
      found({ entities: [entity('a')], relationships: [rel('a', 'x'), rel('y', 'a')] }),
    ).toEqual([
      { severity: 'error', code: 'unknown-entity', elementId: 'a-x', path: 'relationships[0].to' },
      {
        severity: 'error',
        code: 'unknown-entity',
        elementId: 'y-a',
        path: 'relationships[1].from',
      },
    ]);
  });

  it('reports each attribute name of an entity but the first', () => {
    const attributes = [key, { name: 'id', type: 'int' }, { name: 'Id', type: '' }];
    expect(found({ entities: [entity('a', { attributes }), entity('b')] })).toEqual([
      {
        severity: 'error',
        code: 'duplicate-attribute-name',
        elementId: 'a',
        path: 'entities[0].attributes[1].name',
      },
    ]);
  });

  it('reports an entity without a key attribute, also one without attributes', () => {
    const entities = [
      entity('a', { attributes: [] }),
      entity('b', { attributes: [{ name: 'x', type: '' }] }),
    ];
    expect(found({ entities })).toEqual([
      { severity: 'warning', code: 'entity-without-key', elementId: 'a', path: 'entities[0]' },
      { severity: 'warning', code: 'entity-without-key', elementId: 'b', path: 'entities[1]' },
    ]);
  });

  it('reports an entity without a relationship only when the diagram has some', () => {
    const entities = [entity('a'), entity('b')];
    expect(found({ entities })).toEqual([]);
    expect(found({ entities, relationships: [rel('a', 'a')] })).toEqual([
      {
        severity: 'warning',
        code: 'entity-without-relationship',
        elementId: 'b',
        path: 'entities[1]',
      },
    ]);
  });

  it('reports an attribute that is key and optional', () => {
    const attributes = [{ ...key, optional: true }];
    expect(found({ entities: [entity('a', { attributes })] })).toEqual([
      {
        severity: 'warning',
        code: 'optional-key',
        elementId: 'a',
        path: 'entities[0].attributes[0]',
      },
    ]);
  });

  it('reports each entity name but the first', () => {
    const entities = [entity('a'), entity('b', { name: 'A' })];
    expect(found({ entities })).toEqual([
      {
        severity: 'warning',
        code: 'duplicate-entity-name',
        elementId: 'b',
        path: 'entities[1].name',
      },
    ]);
  });

  it('warns of a relationship with the ends and label of an earlier one, in either direction', () => {
    const labeled = (from: string, to: string, label: string): Relationship => ({
      ...rel(from, to),
      label,
    });
    expect(
      found({
        entities: [entity('a'), entity('b')],
        relationships: [
          labeled('a', 'b', 'places'),
          labeled('b', 'a', 'places'),
          labeled('a', 'b', 'places'),
        ],
      }),
    ).toEqual([
      {
        severity: 'warning',
        code: 'duplicate-relationship',
        elementId: 'b-a',
        path: 'relationships[1]',
      },
      {
        severity: 'warning',
        code: 'duplicate-relationship',
        elementId: 'a-b',
        path: 'relationships[2]',
      },
    ]);
  });

  it('accepts relationships with other labels between the same entities', () => {
    expect(
      found({
        entities: [entity('a'), entity('b')],
        relationships: [
          { ...rel('a', 'b'), label: 'billing' },
          { ...rel('a', 'b'), label: 'shipping' },
        ],
      }),
    ).toEqual([]);
  });

  it('is what the kind offers', () => {
    const model = diagram({ entities: [entity('a', { attributes: [] })] });
    expect(erDiagramKind.validate(model)).toEqual(validateErDiagram(model));
  });
});
