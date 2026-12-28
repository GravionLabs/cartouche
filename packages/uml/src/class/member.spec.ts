import { describe, expect, it } from 'vitest';
import { formatAttribute, formatMethod, parseMemberLine } from './member';

describe('a member line', () => {
  it.each([
    ['+name: Type', { visibility: '+', name: 'name', type: 'Type' }],
    ['  - total : List<Money, Tax> ', { visibility: '-', name: 'total', type: 'List<Money, Tax>' }],
    ['#id', { visibility: '#', name: 'id', type: '' }],
    ['~handler: () => void', { visibility: '~', name: 'handler', type: '() => void' }],
    ['count: int', { visibility: '+', name: 'count', type: 'int' }],
  ])('reads the attribute %s', (line, attribute) => {
    expect(parseMemberLine(line)).toEqual({ attribute });
  });

  it.each([
    ['+pay(amount: Money): void', ['+', 'pay', 'amount: Money', 'void']],
    ['-reset()', ['-', 'reset', '', '']],
    ['on(done: (ok: boolean) => void): this', ['+', 'on', 'done: (ok: boolean) => void', 'this']],
    ['#map<K, V>(k: K): V', ['#', 'map<K, V>', 'k: K', 'V']],
  ])('reads the method %s', (line, [visibility, name, params, returns]) => {
    expect(parseMemberLine(line)).toEqual({ method: { visibility, name, params, returns } });
  });

  it.each([
    ['', /name is missing/],
    ['+', /name is missing/],
    [': Money', /name is missing/],
    ['(a: int)', /name is missing/],
    ['total:', /type after/],
    ['total Money', /no spaces/],
    ['pay(amount: Money', /"\)" of the parameters/],
    ['pay): void', /"\(" of the parameters/],
    ['pay() void', /may follow/],
    ['pay():', /return type/],
  ])('says why %j cannot be read', (line, why) => {
    expect(parseMemberLine(line)).toEqual({ error: expect.stringMatching(why) });
  });

  it.each([
    ['+static total: Money', { visibility: '+', static: true, name: 'total', type: 'Money' }],
    ['static count', { visibility: '+', static: true, name: 'count', type: '' }],
    ['+static: int', { visibility: '+', name: 'static', type: 'int' }],
    ['+static : int', { visibility: '+', name: 'static', type: 'int' }],
    ['-static static: int', { visibility: '-', static: true, name: 'static', type: 'int' }],
    ['+orders$', { visibility: '+', name: 'orders$', type: '' }],
  ])('reads the words of the attribute %s', (line, attribute) => {
    expect(parseMemberLine(line)).toEqual({ attribute });
  });

  it.each([
    ['+static create(): Order', { static: true }, 'create'],
    ['#abstract validate()', { abstract: true }, 'validate'],
    ['+static abstract make()', { static: true, abstract: true }, 'make'],
    ['+abstract static make()', { static: true, abstract: true }, 'make'],
    ['+abstract()', {}, 'abstract'],
    ['+static ()', {}, 'static'],
    ['+abstract abstract()', { abstract: true }, 'abstract'],
  ])('reads the words of the method %s', (line, words, name) => {
    const read = parseMemberLine(line);
    expect('method' in read && read.method).toEqual(expect.objectContaining({ ...words, name }));
    expect('method' in read && Object.keys(read.method).length).toBe(4 + Object.keys(words).length);
  });

  it.each(['+abstract total: Money', 'static abstract total', 'abstract total'])(
    'says why %j cannot be read',
    (line) => {
      expect(parseMemberLine(line)).toEqual({
        error: 'An attribute cannot be abstract, only a method can.',
      });
    },
  );

  it('writes the words after the visibility, static first', () => {
    for (const line of ['+static count: int', '-static static', '#static abstract']) {
      const read = parseMemberLine(line);
      expect('attribute' in read && formatAttribute(read.attribute)).toBe(line);
    }
    for (const line of ['+static create(): Order', '#abstract v()', '~static abstract static()']) {
      const read = parseMemberLine(line);
      expect('method' in read && formatMethod(read.method)).toBe(line);
    }
  });

  // A pattern that starts again at each `<` takes seconds here.
  it('reads a long name of "<" in the time of one pass', () => {
    const name = '<'.repeat(100_000);
    const start = Date.now();
    const read = parseMemberLine(name);
    expect(Date.now() - start).toBeLessThan(1000);
    expect(read).toEqual({ attribute: { visibility: '+', name, type: '' } });
  });

  it.each(['map<K, List<V, W>>', 'a<b> c<d>', 'a>b<c'])(
    'leaves out all from the first "<" to the last ">" of %j',
    (name) => {
      expect(parseMemberLine(name)).toEqual({ attribute: { visibility: '+', name, type: '' } });
    },
  );

  it('does not leave out type parameters over more than one line', () => {
    expect(parseMemberLine('map<K,\nV>')).toEqual({ error: expect.stringMatching(/no spaces/) });
  });

  it('writes what it reads', () => {
    for (const line of ['+name: Type', '#id']) {
      const read = parseMemberLine(line);
      expect('attribute' in read && formatAttribute(read.attribute)).toBe(line);
    }
    for (const line of ['+pay(amount: Money): void', '-reset()']) {
      const read = parseMemberLine(line);
      expect('method' in read && formatMethod(read.method)).toBe(line);
    }
  });
});
