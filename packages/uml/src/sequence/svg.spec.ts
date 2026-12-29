// @vitest-environment jsdom
import {
  layoutSequenceDiagram,
  type Message,
  MESSAGE_KINDS,
  PARTICIPANT_KINDS,
  parseSequenceDiagram,
  renderSequenceDiagramSvg,
  type SequenceDiagram,
  sequenceDiagramKind,
  type SequenceItem,
} from '@gravionlabs/cartouche-uml';
import { describe, expect, it } from 'vitest';
import sample from '../../../../docs/examples/place-order.uml.yaml?raw';

// The package has no DOM types; this is what the tests read of the one of jsdom.
interface Element {
  readonly id: string;
  readonly textContent: string | null;
  getAttribute(name: string): string | null;
  hasAttribute(name: string): boolean;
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
const all = (svg: string, selector: string) => [...read(svg).querySelectorAll(selector)];
const textOf = (svg: string, content: string) =>
  all(svg, 'text').find((text) => text.textContent === content);

const message = (id: string, from: string, to: string, fields: Partial<Message> = {}): Message => ({
  id,
  from,
  to,
  kind: 'sync',
  ...fields,
});

const aDiagram = (
  messages: readonly SequenceItem[],
  fields: Partial<SequenceDiagram> = {},
): SequenceDiagram => ({
  ...sequenceDiagramKind.create('A'),
  participants: ['a', 'b'].map((id) => ({ id, name: id, kind: 'participant' })),
  messages,
  ...fields,
});

/** The arrows of the messages: line, marker and dash. */
const arrowsOf = (svg: string) =>
  all(svg, 'svg > g > path[marker-end]').map((path) => ({
    d: path.getAttribute('d')!,
    end: path.getAttribute('marker-end'),
    dashed: path.hasAttribute('stroke-dasharray'),
  }));

const lifelinesOf = (svg: string) =>
  all(svg, 'svg > path[stroke-dasharray="4 4"]').map((path) => path.getAttribute('d'));

const crossesOf = (svg: string) => all(svg, 'svg > path[stroke-width="2"]');

describe('renderSequenceDiagramSvg', () => {
  const diagram = parseSequenceDiagram(sample);

  it.each(['light', 'dark'] as const)('draws the sample in %s as stored', async (theme) => {
    const svg = renderSequenceDiagramSvg(diagram, { theme });
    expect(read(svg).querySelector('parsererror')).toBeNull();
    await expect(svg).toMatchFileSnapshot(
      `../../../../testdata/sequence-diagram/place-order.${theme}.svg`,
    );
  });

  it('is light without a theme', () => {
    expect(renderSequenceDiagramSvg(diagram)).toBe(
      renderSequenceDiagramSvg(diagram, { theme: 'light' }),
    );
  });

  it('draws a symbol for every kind of participant but the plain one', () => {
    const symbols = PARTICIPANT_KINDS.map((kind) => {
      const svg = renderSequenceDiagramSvg(
        aDiagram([], { participants: [{ id: 'x', name: 'X', kind }] }),
      );
      expect(textOf(svg, 'X')).toBeDefined();
      return all(svg, 'path[transform]')[0]?.getAttribute('d');
    });
    expect(symbols.filter((d) => d === undefined)).toHaveLength(1);
    expect(symbols[PARTICIPANT_KINDS.indexOf('participant')]).toBeUndefined();
    expect(new Set(symbols).size).toBe(PARTICIPANT_KINDS.length);
  });

  it('draws the lifelines and activation bars where the layout puts them', () => {
    const { lifelines, activations } = layoutSequenceDiagram(diagram);
    const svg = renderSequenceDiagramSvg(diagram);
    expect(lifelinesOf(svg)).toEqual(
      [...lifelines.values()].map(({ x, top, bottom }) => `M${x} ${top}V${bottom}`),
    );
    const bars = all(svg, 'svg > rect[stroke]').map((bar) =>
      ['x', 'y', 'width', 'height'].map((name) => Number(bar.getAttribute(name))),
    );
    expect(activations.length).toBeGreaterThan(0);
    expect(bars).toEqual(activations.map(({ rect }) => [rect.x, rect.y, rect.width, rect.height]));
  });

  it('gives each kind of message its arrowhead and line', () => {
    const ends = Object.fromEntries(
      MESSAGE_KINDS.map((kind) => {
        const [arrow] = arrowsOf(
          renderSequenceDiagramSvg(aDiagram([message('m', 'a', 'b', { kind })])),
        );
        return [kind, [arrow!.end, arrow!.dashed]];
      }),
    );
    expect(ends).toEqual({
      sync: ['url(#uml-arrow-filled)', false],
      async: ['url(#uml-arrow)', false],
      reply: ['url(#uml-arrow)', true],
      create: ['url(#uml-arrow)', true],
      destroy: ['url(#uml-arrow-filled)', false],
    });
  });

  it('draws a message to oneself as a loop with its text to the right', () => {
    const svg = renderSequenceDiagramSvg(aDiagram([message('m', 'a', 'a', { text: 'again' })]));
    const { d } = arrowsOf(svg)[0]!;
    expect(d).toContain('Q');
    const corner = Math.max(...[...d.matchAll(/[MLQ]([\d.]+)/g)].map(([, x]) => Number(x)));
    expect(Number(textOf(svg, 'again')!.getAttribute('x'))).toBeGreaterThan(corner);
  });

  it('crosses out what a destroy message ends', () => {
    const destroy = message('m', 'a', 'b', { kind: 'destroy' });
    expect(crossesOf(renderSequenceDiagramSvg(aDiagram([destroy])))).toHaveLength(1);
    expect(crossesOf(renderSequenceDiagramSvg(aDiagram([message('m', 'a', 'b')])))).toHaveLength(0);
  });

  it('draws fragment frames with operator, condition and dividers', () => {
    const { elements, dividers } = layoutSequenceDiagram(diagram);
    const svg = renderSequenceDiagramSvg(diagram);
    for (const text of ['loop', '[for each line]', 'alt', '[payment accepted]', 'opt']) {
      expect(textOf(svg, text)).toBeDefined();
    }
    expect(textOf(svg, '[payment refused]')).toBeDefined();
    const frames = all(svg, 'svg > g > rect[fill="none"]');
    expect(frames).toHaveLength(3);
    const lines = all(svg, 'svg > g > path[stroke-dasharray="6 4"]:not([marker-end])');
    const alt = [...dividers].find(([, at]) => at.length > 0)!;
    const box = elements.get(alt[0])!;
    expect(lines.map((line) => line.getAttribute('d'))).toEqual(
      alt[1].map((y) => `M${box.x} ${y}H${box.x + box.width}`),
    );
  });

  it('draws a critical with its name and the conditions of its options', () => {
    const svg = renderSequenceDiagramSvg(
      aDiagram([
        {
          fragment: 'critical',
          messages: [message('m', 'a', 'b')],
          else: [{ label: 'timeout', messages: [] }],
        },
      ]),
    );
    expect(textOf(svg, 'critical')).toBeDefined();
    expect(textOf(svg, '[timeout]')).toBeDefined();
  });

  it('draws the notes with every line of their text', () => {
    const svg = renderSequenceDiagramSvg(
      aDiagram([message('m', 'a', 'b')], { notes: [{ on: ['a'], after: 'm', text: 'one\ntwo' }] }),
    );
    const y = (text: string) => Number(textOf(svg, text)!.getAttribute('y'));
    expect(y('two') - y('one')).toBe(18);
  });

  it('keeps everything within the picture', () => {
    const svg = renderSequenceDiagramSvg(diagram);
    const [x, y, width, height] = read(svg)
      .querySelector('svg')!
      .getAttribute('viewBox')!
      .split(' ')
      .map(Number) as [number, number, number, number];
    for (const rect of all(svg, 'rect')) {
      const at = (name: string) => Number(rect.getAttribute(name));
      expect(at('x')).toBeGreaterThanOrEqual(x);
      expect(at('y')).toBeGreaterThanOrEqual(y);
      expect(at('x') + at('width')).toBeLessThanOrEqual(x + width);
      expect(at('y') + at('height')).toBeLessThanOrEqual(y + height);
    }
  });

  it('escapes the text of the document', () => {
    const name = `<script>&"'\u0001`;
    const svg = renderSequenceDiagramSvg(
      aDiagram(
        [{ fragment: 'alt', label: name, messages: [message('m', 'a', 'b', { text: name })] }],
        {
          name,
          participants: ['a', 'b'].map((id) => ({ id, name, kind: 'actor' })),
          notes: [{ on: ['a'], text: name }],
        },
      ),
    );
    expect(svg).not.toContain('<script>');
    expect(svg).not.toContain('\u0001');
    expect(read(svg).querySelector('parsererror')).toBeNull();
    expect(read(svg).querySelector('title')?.textContent).toBe('<script>&"\'\uFFFD');
  });

  it('leaves out what names something unknown', () => {
    const known = aDiagram([message('m', 'a', 'b')]);
    const svg = renderSequenceDiagramSvg({
      ...known,
      messages: [...known.messages, message('lost', 'a', 'gone', { kind: 'destroy' })],
      notes: [
        { on: ['gone'], text: 'lost' },
        { on: ['a'], after: 'gone', text: 'lost' },
      ],
    });
    expect(svg).toBe(renderSequenceDiagramSvg(known));
  });

  it('draws an empty diagram', () => {
    const svg = renderSequenceDiagramSvg(sequenceDiagramKind.create('A'));
    expect(read(svg).querySelector('parsererror')).toBeNull();
  });

  it('is the svg of the kind, with every id behind the prefix', () => {
    const svg = sequenceDiagramKind.svg(diagram, { theme: 'dark', idPrefix: 'one-' });
    expect(svg).toBe(renderSequenceDiagramSvg(diagram, { theme: 'dark', idPrefix: 'one-' }));
    const ids = all(svg, '[id]').map((element) => element.id);
    expect(ids).toHaveLength(4);
    expect(ids.every((id) => id.startsWith('one-'))).toBe(true);
    const references = [...svg.matchAll(/url\(#([^)]*)\)/g)].map(([, id]) => id!);
    expect(references.length).toBeGreaterThan(0);
    expect(references.every((id) => ids.includes(id))).toBe(true);
  });

  it('has the text alternative as its description, and the root points to both', () => {
    const svg = renderSequenceDiagramSvg(
      { ...sequenceDiagramKind.create('A <b>'), description: 'One & "two"\nthree' },
      { idPrefix: 'one-' },
    );
    const root = svg.slice(0, svg.indexOf('\n'));
    expect(root).toContain('role="img" aria-labelledby="one-title" aria-describedby="one-desc">');
    expect(svg.split('\n').slice(1, 3)).toEqual([
      '<title id="one-title">A &lt;b&gt;</title>',
      '<desc id="one-desc">One &amp; &quot;two&quot; three An empty sequence diagram.</desc>',
    ]);
  });
});
