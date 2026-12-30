import { describe, expect, it } from 'vitest';
import { DiagramFormatError, DiagramVersionError } from '@gravionlabs/cartouche-format';
import { parseErDiagram } from '@gravionlabs/cartouche-er';

const HEAD = 'kind: er-diagram\nversion: 1\nname: A\n';
const ENTITY = `${HEAD}entities:\n  - id: a\n    name: A\n`;
const RELATIONSHIP = `${HEAD}relationships:\n  - id: r\n    from: a\n    to: b\n`;
const CARDINALITY = '    cardinality: { from: one, to: zero-or-many }\n';

const failure = (text: string): DiagramFormatError => {
  try {
    parseErDiagram(text);
  } catch (error) {
    if (error instanceof DiagramFormatError) return error;
    throw error;
  }
  throw new Error('the text was read');
};

describe('reading an entity-relationship diagram', () => {
  it('reads an empty one', () => {
    expect(parseErDiagram(HEAD)).toStrictEqual({
      kind: 'er-diagram',
      version: 1,
      name: 'A',
      entities: [],
      relationships: [],
    });
  });

  it('reads an attribute that is key and foreign at once, and drops false flags', () => {
    const text = `${ENTITY}    attributes:\n      - { name: id, key: true, foreign: true, unique: false, optional: false }\n`;
    expect(parseErDiagram(text).entities[0]!.attributes).toStrictEqual([
      { name: 'id', type: '', key: true, foreign: true },
    ]);
  });

  it('reads a relationship, which may name entities that are not there', () => {
    const text = `${RELATIONSHIP}    identifying: true\n${CARDINALITY}`;
    expect(parseErDiagram(text).relationships).toStrictEqual([
      {
        id: 'r',
        from: 'a',
        to: 'b',
        identifying: true,
        cardinality: { from: 'one', to: 'zero-or-many' },
      },
    ]);
  });

  it('reads bends as whole numbers, and an empty list as none', () => {
    const bent = (bends: string) =>
      parseErDiagram(`${RELATIONSHIP}${CARDINALITY}    bends: ${bends}\n`).relationships[0]!;

    expect(bent('[{ x: 1.4, y: -2.6 }, { x: 3, y: 4 }]').bends).toEqual([
      { x: 1, y: -3 },
      { x: 3, y: 4 },
    ]);
    expect(bent('[]')).not.toHaveProperty('bends');
  });

  it('reads JSON', () => {
    const json = '{"kind":"er-diagram","version":1,"name":"A","entities":[{"id":"a","name":"A"}]}';
    expect(parseErDiagram(json).entities).toStrictEqual([{ id: 'a', name: 'A', attributes: [] }]);
  });

  it('says of an unknown field that a newer Cartouche may know it', () => {
    const error = failure(`${ENTITY}    indexes: []\n`);
    expect(error.message).toBe(
      'entities[0].indexes is not a known field; a newer Cartouche may know it',
    );
    expect(error.path).toEqual(['entities', 0, 'indexes']);
  });

  it.each<[string, string, (string | number)[]]>([
    ['an unknown field', `${HEAD}other: 1\n`, ['other']],
    ['an unknown field of an entity', `${ENTITY}    indexes: []\n`, ['entities', 0, 'indexes']],
    [
      'an unknown field of an attribute',
      `${ENTITY}    attributes: [{ name: a, sql: x }]\n`,
      ['entities', 0, 'attributes', 0, 'sql'],
    ],
    [
      'a text as flag',
      `${ENTITY}    attributes: [{ name: a, key: yes }]\n`,
      ['entities', 0, 'attributes', 0, 'key'],
    ],
    ['an id used twice', `${ENTITY}  - id: a\n    name: B\n`, ['entities', 1, 'id']],
    ['no cardinality', RELATIONSHIP, ['relationships', 0, 'cardinality']],
    [
      'half a cardinality',
      `${RELATIONSHIP}    cardinality: { from: one }\n`,
      ['relationships', 0, 'cardinality', 'to'],
    ],
    [
      'an unknown cardinality',
      `${RELATIONSHIP}    cardinality: { from: 1, to: one }\n`,
      ['relationships', 0, 'cardinality', 'from'],
    ],
    [
      'bends that are no list',
      `${RELATIONSHIP}${CARDINALITY}    bends: { x: 1, y: 2 }\n`,
      ['relationships', 0, 'bends'],
    ],
    [
      'half a bend',
      `${RELATIONSHIP}${CARDINALITY}    bends: [{ x: 1, y: 2 }, { x: 3 }]\n`,
      ['relationships', 0, 'bends', 1, 'y'],
    ],
    ['another kind', 'kind: class-diagram\nversion: 1\nname: A\n', ['kind']],
  ])('refuses %s with its path', (_what, text, path) => {
    expect(failure(text).path).toEqual(path);
  });

  it('asks for an update for a newer version', () => {
    expect(failure('kind: er-diagram\nversion: 2\nname: A\nnew: 1\n')).toBeInstanceOf(
      DiagramVersionError,
    );
  });
});
