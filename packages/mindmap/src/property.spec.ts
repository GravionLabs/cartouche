import {
  addChild,
  addSibling,
  changeNode,
  copyMindMapBranches,
  MIND_MAP_KIND,
  MIND_MAP_VERSION,
  type MindMapNode,
  moveNode,
  parseMindMap,
  pasteMindMapBranches,
  removeNode,
  serializeMindMap,
  serializeMindMapJson,
} from '@gravionlabs/cartouche-mindmap';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { FIELDS } from './fields';
import { itRefusesBadInput, itRoundTrips, nonEmpty, RUNS } from './testing-arbitraries';
import { mindMaps } from './testing-diagrams';

describe('mind map file, property-based', () => {
  itRoundTrips(mindMaps, parseMindMap, serializeMindMap);
  itRefusesBadInput(
    mindMaps,
    parseMindMap,
    serializeMindMap,
    { kind: MIND_MAP_KIND, version: MIND_MAP_VERSION, name: 'A' },
    [...new Set(Object.values(FIELDS).flat())],
  );
});

describe('mind map JSON, property-based', () => {
  itRoundTrips(mindMaps, parseMindMap, serializeMindMapJson);
});

const ids = (node: MindMapNode): string[] => [node.id, ...node.children.flatMap(ids)];

describe('mind map edits, property-based', () => {
  const step = fc.record({
    edit: fc.constantFrom('child', 'sibling', 'change', 'move', 'remove', 'paste'),
    node: fc.nat(),
    other: fc.nat(),
    place: fc.option(fc.nat(3), { nil: undefined }),
    text: nonEmpty,
  });

  it('keeps any map readable with the same root, whatever is done to it', () => {
    fc.assert(
      fc.property(mindMaps, fc.array(step, { maxLength: 8 }), (start, steps) => {
        let map = start;
        for (const { edit, node, other, place, text } of steps) {
          const all = ids(map.root);
          const id = all[node % all.length]!;
          const target = all[other % all.length]!;
          const copy = copyMindMapBranches(map, [id]);
          map = {
            child: () => addChild(map, id, { text }, place),
            sibling: () => addSibling(map, id, place ? 'after' : 'before', { text }),
            change: () => changeNode(map, id, { text }),
            move: () => moveNode(map, id, target, place),
            remove: () => removeNode(map, id),
            paste: () => (copy ? pasteMindMapBranches(map, copy, target, place).diagram : map),
          }[edit]();
          expect(map.root.id).toBe(start.root.id);
        }
        expect(parseMindMap(serializeMindMap(map))).toStrictEqual(map);
      }),
      RUNS,
    );
  });
});
