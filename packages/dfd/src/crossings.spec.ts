import {
  crossingsOf,
  type DataFlowElement,
  type DataFlowElementType,
} from '@gravionlabs/cartouche-dfd';
import { describe, expect, it } from 'vitest';

const element = (
  id: string,
  parent?: string,
  type: DataFlowElementType = 'process',
): DataFlowElement => ({ id, type, name: id, ...(parent === undefined ? {} : { parent }) });
const boundary = (id: string, parent?: string) => element(id, parent, 'boundary');

/** The ids of the boundaries that one flow crosses. */
const crossed = (elements: readonly DataFlowElement[], from: string, to: string) =>
  (crossingsOf({ elements, flows: [{ id: 'f', from, to }] }).get('f') ?? []).map(({ id }) => id);

const nested = [
  element('outside'),
  boundary('outer'),
  element('a', 'outer'),
  element('b', 'outer'),
  boundary('inner', 'outer'),
  element('c', 'inner'),
  boundary('sibling', 'outer'),
  element('d', 'sibling'),
];

describe('crossingsOf', () => {
  it.each([
    ['no boundary at all', 'outside', 'outside', []],
    ['the same boundary', 'a', 'b', []],
    ['into a boundary', 'outside', 'a', ['outer']],
    ['out of a boundary', 'a', 'outside', ['outer']],
    ['into one within the same boundary', 'a', 'c', ['inner']],
    ['into nested ones, the outer first', 'outside', 'c', ['outer', 'inner']],
    ['out of nested ones, the inner first', 'c', 'outside', ['inner', 'outer']],
    ['between siblings, the one it leaves first', 'c', 'd', ['inner', 'sibling']],
  ])('lists what holds exactly one end: %s', (_, from, to, expected) => {
    expect(crossed(nested, from, to)).toEqual(expected);
  });

  it('takes a boundary as an end that does not lie in itself', () => {
    expect(crossed(nested, 'inner', 'c')).toEqual(['inner']);
    expect(crossed(nested, 'outside', 'inner')).toEqual(['outer']);
    expect(crossed(nested, 'outside', 'outer')).toEqual([]);
  });

  it('gives the elements by flow, and leaves out a flow that crosses none', () => {
    const crossings = crossingsOf({
      elements: nested,
      flows: [
        { id: 'in', from: 'outside', to: 'a' },
        { id: 'stay', from: 'a', to: 'b' },
      ],
    });
    expect([...crossings]).toEqual([['in', [nested[1]]]]);
  });

  it('leaves out a flow from or to an unknown element', () => {
    expect(crossed(nested, 'a', 'nobody')).toEqual([]);
    expect(crossed(nested, 'nobody', 'a')).toEqual([]);
  });

  it('takes an unknown parent, and one that is no boundary, as none', () => {
    const elements = [
      element('outside'),
      boundary('zone'),
      element('holder', 'zone'),
      element('in-process', 'holder'),
      element('lost', 'nowhere'),
    ];
    expect(crossed(elements, 'outside', 'lost')).toEqual([]);
    expect(crossed(elements, 'outside', 'in-process')).toEqual([]);
    expect(crossed(elements, 'holder', 'in-process')).toEqual(['zone']);
  });

  it('ends at a circle of parents, and still counts the boundary right around an end', () => {
    const elements = [
      element('outside'),
      boundary('x', 'y'),
      boundary('y', 'x'),
      boundary('own', 'own'),
      element('a', 'x'),
      element('b', 'y'),
      element('c', 'own'),
    ];
    expect(crossed(elements, 'outside', 'a')).toEqual(['x']);
    expect(crossed(elements, 'a', 'b')).toEqual(['x', 'y']);
    expect(crossed(elements, 'c', 'outside')).toEqual(['own']);
  });
});
