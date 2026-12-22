// A large diagram for the benchmarks, the same on every run.

import {
  CARDINALITIES,
  ER_DIAGRAM_KIND,
  ER_DIAGRAM_VERSION,
  type Entity,
  type ErDiagram,
  type Relationship,
} from '../model';

/** A small seeded random number generator (mulberry32): the same seed gives the same numbers. */
function seededRandom(seed: number): (below: number) => number {
  let a = seed >>> 0;
  return (below) => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * below);
  };
}

/**
 * A diagram of `count` entities with 6 attributes each and 1.3 relationships per entity. A
 * relationship goes from any earlier entity, every 20th entity also has one to itself, every other
 * one has a label. There are no positions: the layout places everything.
 */
export function largeErDiagram(count: number, seed = 1): ErDiagram {
  const random = seededRandom(seed);

  const entities: Entity[] = Array.from({ length: count }, (_, i) => ({
    id: `entity-${i + 1}`,
    name: `Entity${i + 1}`,
    attributes: [
      { name: 'id', type: 'uuid', key: true },
      { name: `entity${random(count) + 1}_id`, type: 'uuid', foreign: true },
      { name: 'code', type: 'text', unique: true },
      { name: 'name', type: 'text' },
      { name: 'created_at', type: 'timestamp' },
      { name: 'note', type: 'text', optional: true },
    ],
  }));

  const relationships: Relationship[] = Array.from({ length: Math.round(count * 1.3) }, (_, i) => {
    // Every entity but the first has a relationship; the further ones end anywhere.
    const to = i < count - 1 ? i + 1 : 1 + random(count - 1);
    const from = i % 20 === 7 ? to : random(to);
    return {
      id: `relationship-${i + 1}`,
      from: `entity-${from + 1}`,
      to: `entity-${to + 1}`,
      ...(i % 2 === 0 ? { label: `has ${i + 1}` } : {}),
      ...(i % 3 === 0 ? { identifying: true } : {}),
      cardinality: {
        from: CARDINALITIES[random(CARDINALITIES.length)]!,
        to: CARDINALITIES[random(CARDINALITIES.length)]!,
      },
    };
  });

  return {
    kind: ER_DIAGRAM_KIND,
    version: ER_DIAGRAM_VERSION,
    name: `Large entity-relationship diagram (${count} entities)`,
    entities,
    relationships,
  };
}
