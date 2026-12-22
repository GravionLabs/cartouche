import { cardCount, createCards, DEFAULT_COUNT, MAX_COUNT } from './cards';

describe('cardCount', () => {
  it('takes a whole number, limited to the maximum', () => {
    expect(cardCount('0')).toBe(0);
    expect(cardCount('250')).toBe(250);
    expect(cardCount('999999')).toBe(MAX_COUNT);
  });

  it('falls back to the default for anything else', () => {
    for (const value of [undefined, '', 'many', '-1', '1.5']) {
      expect(cardCount(value)).toBe(DEFAULT_COUNT);
    }
  });
});

describe('createCards', () => {
  it('creates the number of cards, each but the first connected to an earlier one', () => {
    const { nodes, connections } = createCards(10);

    expect(nodes).toHaveLength(10);
    expect(connections.map((c) => c.targetId)).toEqual(nodes.slice(1).map((n) => n.id));
    const ids = nodes.map((n) => n.id);
    for (const c of connections) {
      expect(ids.indexOf(c.sourceId)).toBeGreaterThanOrEqual(0);
      expect(ids.indexOf(c.sourceId)).toBeLessThan(ids.indexOf(c.targetId));
    }
  });

  it('puts no two cards on the same spot', () => {
    const { nodes } = createCards(50);

    expect(new Set(nodes.map((n) => `${n.position.x},${n.position.y}`)).size).toBe(50);
  });

  it('creates nothing for zero', () => {
    expect(createCards(0)).toEqual({ nodes: [], connections: [] });
  });
});
