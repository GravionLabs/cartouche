// Mind maps for the property-based specs.

import { type Annotation, NODE_COLORS, type NodeColor } from '@gravionlabs/cartouche-format';
import * as fc from 'fast-check';
import { MIND_MAP_KIND, MIND_MAP_VERSION, type MindMap, type MindMapNode } from './model';
import { nonEmpty, record, uniquely } from './testing-arbitraries';
import { allIds } from './tree';

const color: fc.Arbitrary<NodeColor> = fc.oneof(
  fc.constantFrom(...NODE_COLORS),
  fc.stringMatching(/^#[0-9a-fA-F]{6}$/).map((value) => value as NodeColor),
);

const { node } = fc.letrec<{ node: MindMapNode }>((tie) => ({
  node: record<MindMapNode, 'id' | 'text' | 'children'>(
    {
      id: nonEmpty,
      text: nonEmpty,
      color,
      children: fc.oneof(
        { maxDepth: 3, depthSize: 'small' },
        fc.constant<MindMapNode[]>([]),
        fc.array(tie('node'), { maxLength: 3 }),
      ),
    },
    ['id', 'text', 'children'],
  ),
}));

/** The tree with ids that no two nodes share. */
function withUniqueIds(tree: MindMapNode, id: (id: string) => string): MindMapNode {
  return { ...tree, id: id(tree.id), children: tree.children.map((c) => withUniqueIds(c, id)) };
}

/** Notes and frames, at least one, of a map whose topics have the ids `topics`. */
function annotations(topics: readonly string[]): fc.Arbitrary<Annotation[]> {
  const target = fc.oneof(fc.constantFrom(...topics), nonEmpty);
  const note = record(
    { id: nonEmpty, type: fc.constant('note' as const), text: nonEmpty, to: target, color },
    ['id', 'type', 'text', 'to'],
  );
  const frame = record(
    {
      id: nonEmpty,
      type: fc.constant('frame' as const),
      name: nonEmpty,
      color,
      around: fc.array(target, { minLength: 1, maxLength: 3 }),
    },
    ['id', 'type', 'around'],
  );
  return fc.array(fc.oneof(note, frame), { minLength: 1, maxLength: 3 }).map((items) => {
    const id = uniquely();
    topics.forEach(id);
    return items.map((item) => ({ ...item, id: id(item.id) }));
  });
}

const plainMaps: fc.Arbitrary<MindMap> = record<MindMap, 'kind' | 'version' | 'name' | 'root'>(
  {
    kind: fc.constant(MIND_MAP_KIND),
    version: fc.constant(MIND_MAP_VERSION),
    name: nonEmpty,
    description: nonEmpty,
    root: node.map((tree) => withUniqueIds(tree, uniquely())),
  },
  ['kind', 'version', 'name', 'root'],
);

/** Any mind map in the normal form of the reader. */
export const mindMaps: fc.Arbitrary<MindMap> = plainMaps.chain((map) =>
  fc
    .option(annotations([...allIds(map.root)]), { nil: undefined })
    .map((given) => ({ ...map, ...(given && { annotations: given }) })),
);
