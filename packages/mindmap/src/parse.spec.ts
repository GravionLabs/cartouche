import { describe, expect, it } from 'vitest';
import { DiagramFormatError, DiagramVersionError } from '@gravionlabs/cartouche-format';
import {
  mindMapKind,
  parseMindMap,
  serializeMindMap,
  serializeMindMapJson,
} from '@gravionlabs/cartouche-mindmap';
import { MAX_BRANCH_LEVELS, chain } from './testing-depth';

const HEAD = 'kind: mindmap\nversion: 1\nname: A\n';
const ROOT = 'root: {id: r, text: R}\n';

/** The error of a text that must be refused. */
function refusal(text: string): DiagramFormatError {
  let error: unknown;
  try {
    parseMindMap(text);
  } catch (e) {
    error = e;
  }
  expect(error).toBeInstanceOf(DiagramFormatError);
  return error as DiagramFormatError;
}

describe('parseMindMap', () => {
  it('gives a minimal document a root without children and no other fields', () => {
    expect(parseMindMap(HEAD + ROOT)).toStrictEqual({
      kind: 'mindmap',
      version: 1,
      name: 'A',
      root: { id: 'r', text: 'R', children: [] },
    });
  });

  it('reads every field and keeps the order of the children', () => {
    const mindMap = parseMindMap(
      `${HEAD}description: d\nroot:\n  id: r\n  text: R\n  color: red\n  children:\n` +
        "    - {id: b, text: B, color: '#AbCdEf', children: [{id: c, text: C}]}\n" +
        '    - {id: a, text: A, children: []}\n',
    );
    expect(mindMap).toStrictEqual({
      kind: 'mindmap',
      version: 1,
      name: 'A',
      description: 'd',
      root: {
        id: 'r',
        text: 'R',
        color: 'red',
        children: [
          {
            id: 'b',
            text: 'B',
            color: '#AbCdEf',
            children: [{ id: 'c', text: 'C', children: [] }],
          },
          { id: 'a', text: 'A', children: [] },
        ],
      },
    });
  });

  it('takes an empty description as not set', () => {
    expect(parseMindMap(`${HEAD}description: ''\n${ROOT}`)).not.toHaveProperty('description');
  });

  it.each<[string, string, (string | number)[], RegExp]>([
    ['another kind', `kind: other\nversion: 1\nname: A\n${ROOT}`, ['kind'], /must be "mindmap"/],
    ['no name', `kind: mindmap\nversion: 1\n${ROOT}`, ['name'], /name must be a text/],
    ['no root', HEAD, ['root'], /root must be a mapping/],
    ['a list as root', `${HEAD}root: []`, ['root'], /root must be a mapping/],
    ['a root without id', `${HEAD}root: {text: R}`, ['root', 'id'], /not empty/],
    ['a root without text', `${HEAD}root: {id: r}`, ['root', 'text'], /not empty/],
    ['an unknown field', `${HEAD}${ROOT}relations: []`, ['relations'], /is not a known field/],
    [
      'a position',
      `${HEAD}root: {id: r, text: R, children: [{id: a, text: A, position: {x: 0, y: 0}}]}`,
      ['root', 'children', 0, 'position'],
      /root\.children\[0\]\.position is not a known field/,
    ],
    [
      'children that are no list',
      `${HEAD}root: {id: r, text: R, children: {}}`,
      ['root', 'children'],
      /must be a list/,
    ],
    [
      'a child that is no mapping',
      `${HEAD}root: {id: r, text: R, children: [a]}`,
      ['root', 'children', 0],
      /must be a mapping/,
    ],
    [
      'an unknown color',
      `${HEAD}root: {id: r, text: R, color: black}`,
      ['root', 'color'],
      /must be one of red/,
    ],
    [
      'the id of the root used again',
      `${HEAD}root: {id: r, text: R, children: [{id: r, text: A}]}`,
      ['root', 'children', 0, 'id'],
      /already the id of root$/,
    ],
    [
      'an id used twice in different branches',
      `${HEAD}root: {id: r, text: R, children: [{id: a, text: A, children: [{id: x, text: X}]}, {id: x, text: Y}]}`,
      ['root', 'children', 1, 'id'],
      /already the id of root\.children\[0\]\.children\[0\]/,
    ],
  ])('refuses %s with its path', (_what, text, path, message) => {
    const error = refusal(text);
    expect(error.path).toEqual(path);
    expect(error.message).toMatch(message);
  });

  it.each([
    ['YAML', serializeMindMap],
    ['JSON', serializeMindMapJson],
  ])('reads a tree of %s as deep as the limit and refuses a deeper one', (_form, serialize) => {
    const deepest = chain(MAX_BRANCH_LEVELS);
    expect(parseMindMap(serialize(deepest))).toStrictEqual(deepest);
    expect(refusal(serialize(chain(MAX_BRANCH_LEVELS + 1))).message).toMatch(
      /nested more than 100 levels deep/,
    );
  });

  it('asks for an update for a newer version', () => {
    expect(() => parseMindMap(`kind: mindmap\nversion: 2\nname: A\n${ROOT}`)).toThrow(
      DiagramVersionError,
    );
  });
});

describe('mindMapKind', () => {
  const model = parseMindMap(
    `${HEAD}root: {id: r, text: R, children: [{id: a, text: A}, {id: b, text: B, children: [{id: c, text: C}]}]}`,
  );

  it('names its files', () => {
    expect(mindMapKind.filePatterns).toEqual(['*.mindmap.yaml', '*.mindmap.json']);
  });

  it('gives a new mind map a root whose text is the name', () => {
    expect(mindMapKind.create('New')).toStrictEqual({
      kind: 'mindmap',
      version: 1,
      name: 'New',
      root: { id: 'root', text: 'New', children: [] },
    });
  });

  it('finds nodes and their paths', () => {
    expect(mindMapKind.pathOf(model, 'r')).toEqual(['root']);
    expect(mindMapKind.pathOf(model, 'c')).toEqual(['root', 'children', 1, 'children', 0]);
    expect(mindMapKind.pathOf(model, 'x')).toBeUndefined();
  });

  it.each<[(string | number)[], string | undefined]>([
    [['root'], 'r'],
    [['root', 'text'], 'r'],
    [['root', 'children'], 'r'],
    [['root', 'children', 1, 'children', 0, 'text'], 'c'],
    [['root', 'children', 9], undefined],
    [['root', 'children', 9, 'children', 0], undefined],
    [['name'], undefined],
    [[], undefined],
  ])('names the node at %j', (path, id) => {
    expect(mindMapKind.elementAt(model, path)).toBe(id);
  });
});
