import { ancestorsOf, type Nestable, nestingOf } from '@gravionlabs/cartouche-format';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { RUNS } from '../testing-arbitraries';
import { layoutNested } from '@gravionlabs/cartouche-drawing';

const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
const id = fc.constantFrom(...ids);

/** Elements with any parents: unknown ones and circles too. */
const elements: fc.Arbitrary<Nestable[]> = fc
  .uniqueArray(id, { maxLength: ids.length })
  .chain((used) =>
    fc.tuple(
      ...used.map((own) =>
        fc
          .option(fc.oneof(id, fc.constant('nowhere')), { nil: undefined })
          .map((parent) => ({ id: own, ...(parent === undefined ? {} : { parent }) })),
      ),
    ),
  );

describe('nested elements, property-based', () => {
  it('has every element once, as a root or in another, and no circle', () => {
    fc.assert(
      fc.property(elements, (all) => {
        const nesting = nestingOf(all);
        const listed = [...nesting.roots, ...[...nesting.childrenOf.values()].flat()];
        expect(listed.map((e) => e.id).sort()).toEqual(all.map((e) => e.id).sort());
        for (const { id } of all) expect(ancestorsOf(nesting, id)).not.toContain(id);
      }),
      RUNS,
    );
  });

  it('places every element in whole pixels, inside its holders', () => {
    const links = fc.array(fc.record({ from: id, to: id }), { maxLength: 4 });
    fc.assert(
      fc.property(elements, links, (all, joined) => {
        const known = new Set(all.map((e) => e.id));
        const layout = layoutNested({
          elements: all,
          links: joined.map((link, i) => ({ ...link, id: `link${i}` })),
          sizeOf: (_, holds) => ({ width: 80, height: holds ? 20 : 40 }),
          labelOf: (link) => link.id,
          padding: 16,
        });
        const nesting = nestingOf(all);
        for (const { id } of all) {
          const inner = layout.elements.get(id)!;
          expect(Object.values(inner).every(Number.isInteger)).toBe(true);
          for (const holder of ancestorsOf(nesting, id)) {
            const outer = layout.elements.get(holder)!;
            expect(inner.x).toBeGreaterThan(outer.x);
            expect(inner.y).toBeGreaterThan(outer.y);
            expect(inner.x + inner.width).toBeLessThan(outer.x + outer.width);
            expect(inner.y + inner.height).toBeLessThan(outer.y + outer.height);
          }
        }
        expect(layout.routes.size).toBe(
          joined.filter(({ from, to }) => known.has(from) && known.has(to)).length,
        );
      }),
      RUNS,
    );
  });
});
