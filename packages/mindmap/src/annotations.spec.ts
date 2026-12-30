import { type Annotation, formatPath, type Rect } from '@gravionlabs/cartouche-format';
import {
  addChild,
  copyMindMapBranches,
  layoutMindMap,
  type MindMap,
  mindMapKind as kind,
  parseMindMap as parse,
  pasteMindMapBranches,
  removeNode,
  validateMindMap,
} from '@gravionlabs/cartouche-mindmap';
import { describe, expect, it } from 'vitest';

const HEAD = `kind: mindmap
version: 1
name: Launch
root:
  id: launch
  text: Launch
  children:
    - id: marketing
      text: Marketing
      children:
        - id: site
          text: Website
        - id: news
          text: News
    - id: support
      text: Support
`;
const TEXT = `${HEAD}annotations:
  - id: who
    type: note
    text: Who writes it?
    to: site
  - id: first
    type: frame
    name: First week
    color: teal
    around:
      - marketing
      - site
`;

const support = kind.annotations!;
const note = (id: string, to: string, text = 'Why is this so?'): Annotation => ({
  id,
  type: 'note',
  text,
  to,
});
const overlap = (a: Rect, b: Rect) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const holds = (outer: Rect, inner: Rect) =>
  inner.x >= outer.x &&
  inner.y >= outer.y &&
  inner.x + inner.width <= outer.x + outer.width &&
  inner.y + inner.height <= outer.y + outer.height;

describe('the file of a mind map with notes and frames', () => {
  it('is written back byte by byte, as YAML and as JSON', async () => {
    const model = parse(TEXT);
    const json = kind.exporters.find(({ id }) => id === 'json')!;
    const [copy] = await json.export(model, { baseName: 'a' });

    expect(kind.serialize(model)).toBe(TEXT);
    expect(parse(copy!.content as string)).toStrictEqual(model);
  });

  it('is as before without them', () => {
    expect(parse(HEAD)).not.toHaveProperty('annotations');
    expect(kind.serialize(parse(HEAD))).toBe(HEAD);
    expect(kind.layout(parse(HEAD))).not.toHaveProperty('annotations');
  });

  it.each([
    ['without a target', '    to: site\n', '', 'annotations[0].to'],
    [
      'with a position',
      '    to: site\n',
      '    to: site\n    position: { x: 1, y: 2 }\n',
      'annotations[0].position',
    ],
    ['with the id of a topic', 'id: who', 'id: news', 'annotations[0].id'],
  ])('is refused for a note %s', (_what, old, now, path) => {
    expect(() => parse(TEXT.replace(old, now))).toThrow(path);
  });
});

describe('the notes and frames of a mind map', () => {
  it('may name every topic and nothing else', () => {
    const model = parse(TEXT);
    expect(support.targets(model)).toEqual(['launch', 'marketing', 'site', 'news', 'support']);
    expect(support.linkedNotesOnly).toBe(true);
    expect(kind.validate(model)).toEqual([]);

    const unknown = support.replace(model, [
      note('a', 'gone'),
      { id: 'b', type: 'frame', around: ['site', 'a', 'site'] },
    ]);
    expect(validateMindMap(unknown).map(({ code, path }) => [code, formatPath(path)])).toEqual([
      ['unknown-note-target', 'annotations[0].to'],
      ['unknown-frame-element', 'annotations[1].around[1]'],
      ['repeated-frame-element', 'annotations[1].around[2]'],
    ]);
  });

  it('are found by id and by path beside the topics', () => {
    const model = parse(TEXT);
    expect(kind.pathOf(model, 'first')).toEqual(['annotations', 1]);
    expect(kind.pathOf(model, 'site')).toEqual(['root', 'children', 0, 'children', 0]);
    expect(kind.elementAt(model, ['annotations', 1, 'around', 0])).toBe('first');
    expect(kind.elementAt(model, ['annotations', 2])).toBeUndefined();
    expect(kind.elementAt(parse(HEAD), ['annotations', 0])).toBeUndefined();
  });

  it('are left out again without changing the model', () => {
    const model = parse(TEXT);
    expect(support.replace(model, [])).toStrictEqual(parse(HEAD));
    expect(model).toStrictEqual(parse(TEXT));
  });

  it('keep their ids, and those they miss, from new topics', () => {
    const model = support.replace(parse(HEAD), [note('idea', 'idea-2')]);
    const next = addChild(model, 'support', { text: 'Idea' });
    expect(next.root.children[1]!.children[0]!.id).toBe('idea-3');

    const copy = copyMindMapBranches(next, ['idea-3'])!;
    expect(pasteMindMapBranches(model, copy, 'support').ids).toEqual(['idea-3']);
  });
});

describe('the picture of a mind map with notes and frames', () => {
  it('has them in place without moving a topic, and grows for them', () => {
    const before = layoutMindMap(parse(HEAD));
    const { annotations, elements, bounds, routes } = layoutMindMap(parse(TEXT));

    expect(routes).toEqual(before.routes);
    for (const [id, rect] of before.elements) expect(elements.get(id)).toEqual(rect);
    expect([...elements.keys()].slice(before.elements.size)).toEqual(['first', 'who']);
    for (const rect of elements.values()) expect(holds(bounds, rect)).toBe(true);
    for (const id of ['marketing', 'site']) {
      expect(holds(annotations!.frames.get('first')!.box, elements.get(id)!)).toBe(true);
    }
    expect(annotations!.lines.has('who')).toBe(true);
  });

  it('covers no topic with a note, and no note with another', () => {
    const plain = parse(HEAD);
    const topics = [...layoutMindMap(plain).elements.values()];
    const model = support.replace(
      plain,
      support
        .targets(plain)
        .flatMap((id) => [note(`1 ${id}`, id), note(`2 ${id}`, id, 'A longer text. '.repeat(6))]),
    );
    const notes = [...layoutMindMap(model).annotations!.notes.values()];

    expect(notes).toHaveLength(10);
    notes.forEach((rect, i) => {
      const others = [...topics, ...notes.filter((_, j) => j !== i)];
      expect(others.filter((other) => overlap(rect, other))).toEqual([]);
    });
  });

  it('leaves out what belongs to hidden topics alone', () => {
    const model = support.replace(parse(HEAD), [
      note('hidden', 'site'),
      note('shown', 'marketing'),
      note('lost', 'gone'),
      { id: 'inside', type: 'frame', around: ['site', 'news'] },
      { id: 'partly', type: 'frame', around: ['site', 'marketing'] },
    ]);
    const { annotations, elements, marks } = layoutMindMap(model, new Set(['marketing']));

    expect([...annotations!.notes.keys()]).toEqual(['shown', 'lost']);
    expect([...annotations!.lines.keys()]).toEqual(['shown']);
    expect([...annotations!.frames.keys()]).toEqual(['partly']);
    expect(elements.has('hidden') || elements.has('inside')).toBe(false);
    const { x, y, width } = elements.get('marketing')!;
    expect(annotations!.frames.get('partly')!.box).toMatchObject({
      x: Math.floor(x) - 10,
      y: Math.floor(y) - 10,
      width: Math.ceil(x + width) + 10 - (Math.floor(x) - 10),
    });
    const [mark] = marks.get('marketing')!;
    for (const rect of annotations!.notes.values()) expect(overlap(rect, mark!)).toBe(false);
  });

  it('draws frames behind and notes in front, and counts both', () => {
    const svg = kind.svg(parse(TEXT), {});
    const at = (text: string) => svg.indexOf(`>${text}<`);

    expect(at('First week')).toBeGreaterThan(0);
    expect(at('First week')).toBeLessThan(at('Marketing'));
    expect(at('Who writes it?')).toBeGreaterThan(at('Support'));
    expect(svg).toContain('1 note and 1 frame');
  });

  it('gives what was removed no id that a note names, and keeps its color', () => {
    const from: MindMap = parse(
      HEAD.replace('text: Support', 'text: Support\n      color: "#123456"'),
    );
    const to = support.replace(removeNode(from, 'support'), [note('n', 'support')]);
    const svg = kind.diffSvg!(from, to, {});

    expect(svg).toContain('>Support<');
    expect(svg).toContain('>Why is this so?<');
    // Only the line of a note has these dashes.
    expect(svg).not.toContain('stroke-dasharray="4 3"');
    const plain = kind.diffSvg!(from, removeNode(from, 'support'), {});
    expect(plain).toContain('#123456');
    expect(svg).toContain('#123456');
  });
});
