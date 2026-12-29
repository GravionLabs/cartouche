// @vitest-environment jsdom
import {
  drawStateTransitions,
  layoutStateDiagram,
  parseStateDiagram,
  renderStateDiagramSvg,
  type State,
  type StateDiagram,
  stateDiagramKind,
  stateSize,
  type Transition,
  textSize,
} from '@gravionlabs/cartouche-uml';
import { describe, expect, it } from 'vitest';
import choice from '../../../../testdata/state-diagram/choice.uml.yaml?raw';
import history from '../../../../testdata/state-diagram/history.uml.yaml?raw';
import fork from '../../../../testdata/state-diagram/fork.uml.yaml?raw';
import order from '../../../../testdata/state-diagram/order.uml.yaml?raw';
import placed from '../../../../testdata/state-diagram/placed.uml.yaml?raw';
import player from '../../../../testdata/state-diagram/player.uml.yaml?raw';

// The package has no DOM types; this is what the tests read of the one of jsdom.
interface Element {
  readonly id: string;
  readonly textContent: string | null;
  getAttribute(name: string): string | null;
}
declare const DOMParser: new () => {
  parseFromString(
    text: string,
    type: 'image/svg+xml',
  ): {
    querySelector(selector: string): Element | null;
    querySelectorAll(selector: string): Iterable<Element>;
  };
};

const read = (svg: string) => new DOMParser().parseFromString(svg, 'image/svg+xml');
const textsIn = (svg: string) =>
  [...read(svg).querySelectorAll('text')].map((text) => text.textContent);
const linesIn = (svg: string) => [...read(svg).querySelectorAll('svg > path[fill="none"]')];

const state = (id: string, fields: Partial<State> = {}): State => ({
  id,
  type: 'state',
  name: id,
  ...fields,
});
const transition = (from: string, to: string, fields: Partial<Transition> = {}): Transition => ({
  id: `${from}-${to}`,
  from,
  to,
  ...fields,
});
const aDiagram = (fields: Partial<StateDiagram>): StateDiagram => ({
  ...stateDiagramKind.create('A'),
  ...fields,
});

type Box = { x: number; y: number; width: number; height: number };
const overlap = (a: Box, b: Box) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const inside = (a: Box, b: Box) =>
  a.x >= b.x && a.y >= b.y && a.x + a.width <= b.x + b.width && a.y + a.height <= b.y + b.height;

const samples = Object.entries({ order, placed, player, choice, fork, history });

describe.each(samples)('the sample %s', (name, text) => {
  const diagram = parseStateDiagram(text);
  const layout = layoutStateDiagram(diagram);
  const rect = (id: string) => layout.elements.get(id)!;
  const holders = new Set(diagram.states.map(({ parent }) => parent));

  it.each(['light', 'dark'] as const)('is drawn in %s as stored', async (theme) => {
    const svg = renderStateDiagramSvg(diagram, { theme });
    expect(read(svg).querySelector('parsererror')).toBeNull();
    await expect(svg).toMatchFileSnapshot(
      `../../../../testdata/state-diagram/${name}.${theme}.svg`,
    );
  });

  it('keeps given positions, and encloses states in their holder', () => {
    const moved = diagram.states.filter(
      (s) => s.position && (rect(s.id).x !== s.position.x || rect(s.id).y !== s.position.y),
    );
    const outside = diagram.states.filter((s) => s.parent && !inside(rect(s.id), rect(s.parent)));
    expect([moved, outside]).toEqual([[], []]);
  });

  it('draws every transition, clear of the cards it does not join', () => {
    const { transitions } = drawStateTransitions(diagram, layout);
    expect(transitions).toHaveLength(diagram.transitions.length);
    const crossed = transitions.flatMap(({ transition: t, points }) =>
      diagram.states
        .filter((s) => !holders.has(s.id) && s.id !== t.from && s.id !== t.to)
        .filter((s) =>
          points.slice(1).some((to, i) => {
            const from = points[i]!;
            return overlap(rect(s.id), {
              x: Math.min(from.x, to.x),
              y: Math.min(from.y, to.y),
              width: Math.abs(to.x - from.x) || 1,
              height: Math.abs(to.y - from.y) || 1,
            });
          }),
        )
        .map((s) => `${t.id} across ${s.id}`),
    );
    expect(crossed).toEqual([]);
  });

  it('keeps labels off the cards, the headings and each other', () => {
    const { texts } = drawStateTransitions(diagram, layout);
    const cards = diagram.states.map((s) => {
      const box = rect(s.id);
      return holders.has(s.id) ? { ...box, height: stateSize(s, true).height } : box;
    });
    const over = texts.flatMap((label, i) =>
      [...cards, ...texts.slice(i + 1).map(({ box }) => box)]
        .filter((other) => overlap(label.box, other))
        .map(() => label.transitionId),
    );
    expect(over).toEqual([]);
  });
});

describe('layoutStateDiagram', () => {
  it('places states in the direction and spacing of the diagram', () => {
    const states = [state('a'), state('b')];
    const transitions = [transition('a', 'b')];
    const at = (fields: Partial<StateDiagram>) => {
      const { elements } = layoutStateDiagram(aDiagram({ states, transitions, ...fields }));
      return [elements.get('a')!, elements.get('b')!] as const;
    };
    const [a, b] = at({});
    expect(b.y).toBeGreaterThan(a.y + a.height);
    const [left, right] = at({ direction: 'left-right' });
    expect(right.x).toBeGreaterThan(left.x + left.width);
    const [c, d] = at({ spacing: 'spacious' });
    expect(d.y - c.y).toBeGreaterThan(b.y - a.y);
  });

  it('puts states without a position beside the given ones, inside and outside a holder', () => {
    const states = [
      state('h'),
      state('a', { parent: 'h', position: { x: 0, y: 0 } }),
      state('b', { parent: 'h' }),
      state('c'),
    ];
    const { elements } = layoutStateDiagram(aDiagram({ states }));
    const [h, a, b, c] = ['h', 'a', 'b', 'c'].map((id) => elements.get(id)!);
    expect(a).toMatchObject({ x: 0, y: 0 });
    expect(overlap(a!, b!)).toBe(false);
    expect(inside(b!, h!)).toBe(true);
    expect(overlap(c!, h!)).toBe(false);
  });

  it('puts them below where something given is beside', () => {
    const states = [
      state('h'),
      state('a', { parent: 'h', position: { x: 0, y: 0 } }),
      state('b', { parent: 'h' }),
      state('c', { position: { x: 180, y: 0 } }),
    ];
    const { elements } = layoutStateDiagram(aDiagram({ states }));
    expect(elements.get('b')!.y).toBeGreaterThan(elements.get('a')!.y);
    expect(overlap(elements.get('b')!, elements.get('c')!)).toBe(false);
  });

  it('opens a diagram with a parent that is missing or in a circle', () => {
    const states = [
      state('a', { parent: 'b' }),
      state('b', { parent: 'a' }),
      state('c', { parent: 'gone' }),
      state('d', { parent: 'd' }),
    ];
    const { elements } = layoutStateDiagram(aDiagram({ states }));
    expect(elements.size).toBe(4);
  });

  it('draws a transition between a state and its holder inside the holder, both ways', () => {
    const states = [state('h'), state('a', { parent: 'h' })];
    const transitions = [transition('a', 'h'), transition('h', 'a')];
    const { elements, routes } = layoutStateDiagram(aDiagram({ states, transitions }));
    for (const points of routes.values()) {
      expect(points).toHaveLength(2);
      expect(points[0]).not.toEqual(points[1]);
    }
    expect(inside(elements.get('a-h')!, elements.get('h')!)).toBe(true);
    expect(routes.get('a-h')).not.toEqual([...routes.get('h-a')!].reverse());
  });
});

describe('renderStateDiagramSvg', () => {
  it('draws the activities, the heading, the dots and the labels', () => {
    const svg = renderStateDiagramSvg(parseStateDiagram(player));
    expect(textsIn(svg)).toEqual(
      expect.arrayContaining([
        'On',
        'entry / load settings',
        'exit / save settings',
        'do / decode audio',
        'play [has media]',
        'seek / move',
      ]),
    );
    // The initial states are a dot each, the final one a ring around a dot.
    expect(svg.match(/<circle /g)).toHaveLength(4);
    expect(linesIn(svg).every((line) => line.getAttribute('marker-end'))).toBe(true);
  });

  it('writes only the parts of a label that are set', () => {
    const labelOf = (fields: Partial<Transition>) =>
      textsIn(
        renderStateDiagramSvg(
          aDiagram({
            states: [state('a'), state('b')],
            transitions: [transition('a', 'b', fields)],
          }),
        ),
      ).slice(2);
    expect(labelOf({})).toEqual([]);
    expect(labelOf({ guard: 'g' })).toEqual(['[g]']);
    expect(labelOf({ action: 'x' })).toEqual(['/ x']);
    expect(labelOf({ trigger: 't', guard: 'g', action: 'x' })).toEqual(['t [g] / x']);
  });

  it('leaves out a transition to an unknown state', () => {
    const known = aDiagram({ states: [state('a')] });
    const svg = renderStateDiagramSvg({ ...known, transitions: [transition('a', 'gone')] });
    expect(svg).toBe(renderStateDiagramSvg(known));
  });

  it('says in the text alternative what lies in what', () => {
    const svg = renderStateDiagramSvg(parseStateDiagram(player), { idPrefix: 'one-' });
    expect(read(svg).querySelector('desc')?.textContent).toBe(
      'A player with states in states. 6 states and 11 transitions. ' +
        'In On: the initial state, Stopped and Active. In Active: Playing and Paused.',
    );
  });

  it('puts every id behind the prefix', () => {
    const svg = stateDiagramKind.svg(parseStateDiagram(player), {
      theme: 'dark',
      idPrefix: 'one-',
    });
    const ids = [...read(svg).querySelectorAll('[id]')].map((element) => element.id);
    expect(ids).toEqual(['one-title', 'one-desc', 'one-state-arrow']);
    expect(svg).toContain('marker-end="url(#one-state-arrow)"');
  });

  it('escapes the text of the document and draws an empty one', () => {
    const name = `<script>&"'`;
    const svg = renderStateDiagramSvg(
      aDiagram({ name, states: [state('a', { name, entry: name })] }),
    );
    expect(svg).not.toContain('<script>');
    expect(read(svg).querySelector('parsererror')).toBeNull();
    const empty = renderStateDiagramSvg(stateDiagramKind.create('A'));
    expect(empty).toContain('An empty state diagram.');
  });
});

describe('a state with a CJK name', () => {
  // Longer than the narrowest card takes: every character is one em of the 13 px of the name.
  const name = '订单服务管理中心'.repeat(3);

  it('is drawn with a card that the name fits into', () => {
    const svg = read(renderStateDiagramSvg(aDiagram({ states: [state('a', { name })] })));
    const [card] = svg.querySelectorAll('g rect');
    const width = Number(card!.getAttribute('width'));
    const drawn = [...svg.querySelectorAll('text')].find((t) => t.textContent === name)!;
    expect(width).toBeGreaterThanOrEqual(
      Array.from(name).length * Number(drawn.getAttribute('font-size')),
    );
    expect(width).toBeGreaterThanOrEqual(textSize(name).width);
  });
});
