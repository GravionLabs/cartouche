import { THEMES } from '@gravionlabs/cartouche-drawing';
import type { Rect } from '@gravionlabs/cartouche-format';
import { describe, expect, it } from 'vitest';
import { addState } from './edits';
import { layoutStateDiagram } from './layout';
import { drawStateTransitions } from './transitions';
import { validateStateDiagram } from './validate';
import { stateDiagramViewKind as kind } from './view-kind';

const PLAIN = `kind: state-diagram
version: 1
name: Order
states:
  - id: start
    type: initial
  - id: open
    name: Open
  - id: paid
    name: Paid
transitions:
  - id: begins
    from: start
    to: open
  - id: pay
    from: open
    to: paid
    trigger: payment received
`;

const ANNOTATED = `${PLAIN}annotations:
  - id: why
    type: note
    text: Paid by the bank.
    to: paid
  - id: how
    type: note
    text: Over the webhook.
    to: pay
  - id: phase
    type: frame
    name: Phase 1
    around:
      - open
      - paid
`;

const read = (text: string) => kind.parse(text).model;
const overlap = (a: Rect, b: Rect) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

describe('notes and frames of a state diagram', () => {
  it('are written as they were read, as YAML and as JSON', async () => {
    const model = read(ANNOTATED);
    const json = kind.exporters.find(({ id }) => id === 'json')!;

    expect(kind.serialize(model)).toBe(ANNOTATED);
    expect(read(String((await json.export(model, { baseName: 'order' }))[0]!.content))).toEqual(
      model,
    );
  });

  it('report what they name and the diagram does not have', () => {
    const model = read(`${PLAIN}annotations:
  - id: lost
    type: note
    text: Lost
    to: gone
  - id: twice
    type: frame
    around: [open, open, gone]
`);

    expect(validateStateDiagram(model).map(({ code, path }) => [code, path.join('.')])).toEqual([
      ['unknown-note-target', 'annotations.0.to'],
      ['repeated-frame-element', 'annotations.1.around.1'],
      ['unknown-frame-element', 'annotations.1.around.2'],
    ]);
  });

  it('are placed around the states, which stay where they were', () => {
    const plain = kind.layout(read(PLAIN));
    const layout = kind.layout(read(ANNOTATED));
    const { notes, frames, lines } = layout.annotations!;

    for (const [id, rect] of plain.elements) expect(layout.elements.get(id)).toEqual(rect);
    for (const note of notes.values()) {
      for (const id of ['start', 'open', 'paid']) {
        expect(overlap(note, plain.elements.get(id)!)).toBe(false);
      }
    }
    expect([...lines.keys()]).toEqual(['why', 'how']);
    const frame = frames.get('phase')!.box;
    for (const id of ['open', 'paid']) {
      const state = plain.elements.get(id)!;
      expect(frame.x).toBeLessThan(state.x);
      expect(frame.y + frame.height).toBeGreaterThan(state.y + state.height);
    }
    expect(kind.pathOf(read(ANNOTATED), 'phase')).toEqual(['annotations', 2]);
    expect(kind.elementAt(read(ANNOTATED), ['annotations', 0])).toBe('why');
  });

  it('cover no label of a transition with a note', () => {
    const model = read(`${PLAIN}annotations:
  - id: how
    type: note
    text: Over the webhook.
    to: pay
`);
    const layout = layoutStateDiagram(model);
    const { texts } = drawStateTransitions(model, layout);

    expect(texts).toHaveLength(1);
    for (const { box } of texts) {
      expect(overlap(layout.annotations!.notes.get('how')!, box)).toBe(false);
    }
  });

  it('are drawn in the picture and counted in its text alternative', () => {
    const svg = kind.svg(read(ANNOTATED), {});

    expect(svg).toContain('>Paid by the bank.</text>');
    expect(svg).toContain('>Phase 1</text>');
    expect(svg).toContain('stroke-dasharray="4 3"');
    expect(svg).toContain('2 notes and 1 frame.');
    expect(kind.svg(read(PLAIN), {})).not.toContain('stroke-dasharray="4 3"');
  });

  it('keep their ids when a removed state has the same one', () => {
    const from = read(`${PLAIN}  - id: undo
    from: paid
    to: open
`);
    const to = read(`${PLAIN}annotations:
  - id: undo
    type: note
    text: There is no way back.
    to: paid
`);

    expect(kind.diffSvg!(from, to, {})).toContain('>There is no way back.</text>');
  });

  it('leave their ids to them when a new state is added', () => {
    const next = addState(read(ANNOTATED), { name: 'why' });

    expect(next.states.at(-1)!.id).toBe('why-2');
  });
});

describe('notes and frames in the picture of a comparison', () => {
  const RED = '#c62828';
  const card = (id: string, x: number, y: number) =>
    `  - { id: ${id}, name: ${id}, position: { x: ${x}, y: ${y} } }\n`;
  const chart = (states: string, annotations = '') =>
    read(
      `kind: state-diagram\nversion: 1\nname: A\nstates:\n${states}transitions: []\n` +
        (annotations && `annotations:\n${annotations}`),
    );
  const draw = (from: ReturnType<typeof chart>, to: ReturnType<typeof chart>) =>
    kind.diffSvg!(from, to, {});
  /** The upper left corners of the borders with this mark. */
  const cornersOf = (svg: string, mark: string) =>
    [...svg.matchAll(new RegExp(`class="mark-${mark}" x="([^"]+)" y="([^"]+)"`, 'g'))].map(
      ([, x, y]) => [Number(x), Number(y)],
    );
  /** The ends of the dashed line of the only removed note. */
  const lineOf = (svg: string) => {
    const line = new RegExp(
      `<path d="M(\\S+) (\\S+)L(\\S+) (\\S+)" fill="none" stroke="${RED}" stroke-dasharray="3 3"`,
    ).exec(svg);
    return line?.slice(1).map(Number);
  };
  const NOTE = '  - { id: n, type: note, text: Hi, to: a, position: { x: 400, y: 0 } }\n';

  it('have the signs of the other changes, and those that stayed none', () => {
    const states = card('a', 0, 0) + card('b', 0, 200);
    const svg = draw(
      chart(
        states,
        '  - { id: same, type: note, text: Same }\n' +
          '  - { id: n, type: note, text: Was }\n' +
          '  - { id: old, type: frame, name: Old, around: [a] }\n',
      ),
      chart(
        states,
        '  - { id: same, type: note, text: Same }\n' +
          '  - { id: n, type: note, text: Is }\n' +
          '  - { id: new, type: frame, name: New, around: [b] }\n',
      ),
    );

    for (const mark of ['added', 'removed', 'changed']) {
      expect(cornersOf(svg, mark)).toHaveLength(1);
      // With the one of the legend.
      expect(svg.split(`class="sign-${mark}"`)).toHaveLength(3);
    }
    expect(svg).toContain('>Old</text>');
    expect(svg).not.toContain('>Was</text>');
    // Only the one that stayed keeps a border of its own; it would fill the dashes of a mark.
    expect(svg.match(new RegExp(`stroke="${THEMES.light.primary}"`, 'g'))).toHaveLength(1);
    expect(svg.match(/<g opacity="0.5">/g)).toHaveLength(1);
    // The new state has no removed frame.
    expect(svg).toContain('2 notes and 1 frame.');
  });

  it('lead from a removed note to its state, which is still there', () => {
    const svg = draw(chart(card('a', 0, 0), NOTE), chart(card('a', 0, 0)));

    expect(cornersOf(svg, 'removed')).toEqual([[400, 0]]);
    const { x, width } = kind.layout(chart(card('a', 0, 0))).elements.get('a')!;
    expect(lineOf(svg)).toMatchObject([400, expect.any(Number), x + width, expect.any(Number)]);
  });

  it('lead from a removed note to its removed state, also when its id is used otherwise', () => {
    // The new `a` is a note far away from where the state was.
    const svg = draw(
      chart(card('a', 0, 0) + card('b', 0, 200), NOTE),
      chart(
        card('b', 0, 200),
        '  - { id: a, type: note, text: Other, position: { x: 0, y: 900 } }\n',
      ),
    );

    expect(cornersOf(svg, 'removed')).toEqual([
      [0, 0],
      [400, 0],
    ]);
    const [, , x, y] = lineOf(svg)!;
    expect(x).toBeLessThan(400);
    expect(y).toBeLessThan(200);
  });

  it('put a removed note elsewhere when something new stands where it was', () => {
    const now = chart(card('a', 0, 0) + card('b', 390, 0));
    const svg = draw(chart(card('a', 0, 0), NOTE), now);

    const [[x, y]] = cornersOf(svg, 'removed') as [[number, number]];
    const b = kind.layout(now).elements.get('b')!;
    expect(overlap({ x, y, width: 36, height: 30 }, b)).toBe(false);
  });

  it('leave a removed note on the state that it covered before', () => {
    const over = '  - { id: n, type: note, text: Hi, position: { x: 10, y: 10 } }\n';

    expect(
      cornersOf(draw(chart(card('a', 0, 0), over), chart(card('a', 0, 0))), 'removed'),
    ).toEqual([[10, 10]]);
  });

  it('leave a removed note in a state that now holds others', () => {
    const inner = '  - { id: i, name: I, parent: p, position: { x: 100, y: 100 } }\n';
    const wide = '  - { id: j, name: J, parent: p, position: { x: 600, y: 300 } }\n';
    const now = chart(`  - { id: p, name: P }\n${inner}${wide}`);
    const was = chart(inner.replace(' parent: p,', ''), NOTE.replace('y: 0', 'y: 200'));

    expect(cornersOf(draw(was, now), 'removed')).toEqual([[400, 200]]);
  });

  it('do not change with the same notes and frames in both', () => {
    const model = read(ANNOTATED);

    expect(kind.diff!(model, read(ANNOTATED))).toEqual({ changes: [], positionsChanged: 0 });
    expect(kind.diffSvg!(model, read(ANNOTATED), {})).toBe(kind.svg(model, {}));
  });
});
