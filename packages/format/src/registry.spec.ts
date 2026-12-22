import { describe, expect, it } from 'vitest';
import { createKindRegistry } from '@gravionlabs/cartouche-format';
import { noteKind } from './testing-kind';

describe('createKindRegistry', () => {
  const first = noteKind('first');
  const second = noteKind('second');

  it('finds a kind by id', () => {
    const registry = createKindRegistry([first, second]);
    expect(registry.get('second')).toBe(second);
    expect(registry.get('third')).toBeUndefined();
    expect(registry.get('toString')).toBeUndefined();
  });

  it('lists all kinds in their order', () => {
    expect(createKindRegistry([second, first]).all()).toEqual([second, first]);
    expect(createKindRegistry([]).all()).toEqual([]);
  });

  it('does not change with the list it was made of', () => {
    const kinds = [first];
    const registry = createKindRegistry(kinds);
    kinds.push(second);
    expect(registry.all()).toEqual([first]);
    expect(registry.get('second')).toBeUndefined();
  });

  it('refuses the same id twice', () => {
    expect(() => createKindRegistry([first, noteKind('first')])).toThrow(/"first".*twice/);
  });
});
