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
