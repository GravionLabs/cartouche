import { MAX_BRANCH_LEVELS, mindMapKind, parseMindMap } from '@gravionlabs/cartouche-mindmap';
import { addTopicBelow, addTopicBeside, removeTopics, renameTopic } from './mindmap-changes';

const MAP = parseMindMap(`kind: mindmap
version: 1
name: Release
root:
  id: release
  text: Release
  children:
    - id: topic
      text: Docs
`);

describe('mind map changes', () => {
  it('gives the id of an added node, also where the usual one is taken', () => {
    const below = addTopicBelow(MAP, 'topic');
    expect(below.id).toBe('topic-2');
    expect(addTopicBeside(MAP, 'topic').id).toBe('topic-2');
  });

  it('adds nothing beside the root, to an unknown node or below the deepest one', () => {
    expect(addTopicBeside(MAP, 'release')).toEqual({ diagram: MAP });
    expect(addTopicBelow(MAP, 'nothing')).toEqual({ diagram: MAP });

    let diagram = mindMapKind.create('Deep');
    let at = 'root';
    for (let level = 0; level < MAX_BRANCH_LEVELS; level++) {
      const next = addTopicBelow(diagram, at);
      [diagram, at] = [next.diagram, next.id!];
    }
    expect(addTopicBelow(diagram, at)).toEqual({ diagram });
  });

  it('takes a typed text only when it says something else', () => {
    expect(renameTopic(MAP, 'topic', ' Manual ').root.children[0]!.text).toBe('Manual');
    for (const typed of ['Docs', '', '  \n ']) expect(renameTopic(MAP, 'topic', typed)).toBe(MAP);
    expect(renameTopic(MAP, 'nothing', 'Manual')).toBe(MAP);
  });

  it('removes branches, but never the root', () => {
    expect(removeTopics(MAP, ['release'])).toBe(MAP);
    expect(removeTopics(MAP, ['release', 'topic']).root.children).toEqual([]);
  });
});
