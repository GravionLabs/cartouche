// @vitest-environment jsdom
import {
  type Flowchart,
  flowchartKind,
  type FlowchartLine,
  type FlowchartNode,
  parseFlowchart,
  renderFlowchartSvg,
  layoutFlowchart,
} from '@gravionlabs/cartouche-flowchart';
import { describe, expect, it } from 'vitest';
import placed from '../../../testdata/flowchart/placed.flow.yaml?raw';
import shapes from '../../../testdata/flowchart/shapes.flow.yaml?raw';

// The package has no DOM types; this is what the tests read of the one of jsdom.
interface Element {
  readonly tagName: string;
  readonly textContent: string | null;
  getAttribute(name: string): string | null;
  querySelector(selector: string): Element | null;
  querySelectorAll(selector: string): Iterable<Element>;
}
declare const DOMParser: new () => {
  parseFromString(text: string, type: 'image/svg+xml'): Element;
};

const read = (svg: string) => new DOMParser().parseFromString(svg, 'image/svg+xml');
const all = (svg: string, selector: string) => [...read(svg).querySelectorAll(selector)];
const texts = (svg: string) => all(svg, 'text').map((text) => text.textContent);

const aFlowchart = (nodes: FlowchartNode[], lines: FlowchartLine[] = []): Flowchart => ({
  ...flowchartKind.create('A'),
  nodes,
  lines,
});
const node = (id: string, fields: Partial<FlowchartNode> = {}): FlowchartNode => ({
  id,
  type: 'node',
  text: id,
  ...fields,
});
/** These attributes of the path of a line from `a` to `b` with the fields. */
const attributes = (fields: Partial<FlowchartLine>, names: string[]) => {
  const svg = renderFlowchartSvg(
    aFlowchart([node('a'), node('b')], [{ id: 'l', from: 'a', to: 'b', ...fields }]),
  );
  const [path] = all(svg, 'svg > path');
  return names.map((name) => path!.getAttribute(name));
};

describe.each(Object.entries({ shapes, placed }))('the sample %s', (name, text) => {
  const flowchart = parseFlowchart(text);

  it.each(['light', 'dark'] as const)('is drawn in %s as stored', async (theme) => {
    const svg = renderFlowchartSvg(flowchart, { theme });
    expect(read(svg).querySelector('parsererror')).toBeNull();
    await expect(svg).toMatchFileSnapshot(`../../../testdata/flowchart/${name}.${theme}.svg`);
  });

  it('draws every text of its nodes and lines', () => {
    const drawn = texts(renderFlowchartSvg(flowchart));
    const wanted = [
      ...flowchart.nodes,
      ...flowchart.lines.filter((l) => l.to !== 'nowhere'),
    ].flatMap((e) => e.text?.split('\n') ?? []);
    expect(wanted.filter((value) => !drawn.includes(value))).toEqual([]);
  });
});

describe('renderFlowchartSvg', () => {
  it.each([
    ['process', ['rect']],
    ['decision', ['path']],
    ['terminator', ['rect']],
    ['input-output', ['path']],
    ['database', ['path', 'path']],
    ['subprocess', ['rect', 'path']],
    ['circle', ['circle']],
  ] as const)('draws the shape %s', (shape, parts) => {
    const svg = renderFlowchartSvg(aFlowchart([node('a', shape === 'process' ? {} : { shape })]));
    const drawn = all(svg, 'svg > g > *').filter(({ tagName }) => tagName !== 'text');
    expect(drawn.map(({ tagName }) => tagName)).toEqual(parts);
  });

  it.each([
    [{}, ['1.5', null, null, 'url(#flowchart-arrow)']],
    [{ style: 'dotted' }, ['1.5', '2 4', null, 'url(#flowchart-arrow)']],
    [{ style: 'thick' }, ['3.5', null, null, 'url(#flowchart-arrow)']],
    [{ arrow: 'both' }, ['1.5', null, 'url(#flowchart-arrow-start)', 'url(#flowchart-arrow)']],
    [{ arrow: 'none' }, ['1.5', null, null, null]],
  ] as const)('draws the line %o', (fields, expected) => {
    expect(
      attributes(fields, ['stroke-width', 'stroke-dasharray', 'marker-start', 'marker-end']),
    ).toEqual(expected);
  });

  it('puts the prefix before every id', () => {
    const svg = renderFlowchartSvg(parseFlowchart(shapes), { idPrefix: 'x-' });
    const ids = [...svg.matchAll(/id="([^"]*)"|url\(#([^)]*)\)/g)].map((m) => m[1] ?? m[2]!);
    expect(ids.filter((id) => !id.startsWith('x-'))).toEqual([]);
  });

  it('draws an empty flowchart', () => {
    const svg = renderFlowchartSvg(aFlowchart([]));
    expect(read(svg).querySelector('desc')!.textContent).toBe('An empty flowchart.');
  });

  it('says what it shows in its description', () => {
    const svg = renderFlowchartSvg(parseFlowchart(placed));
    expect(read(svg).querySelector('desc')!.textContent).toBe(
      '1 process, 1 decision, 1 terminator, 1 database, 1 subprocess and 5 lines in 2 groups. ' +
        'In Warehouse: Pack the goods and Stock. ' +
        'Order received leads to In stock? In stock? leads to Pack the goods: in stock. ' +
        'In stock? leads to Reorder: sold out. Pack the goods and Stock lead to each other. ' +
        'Reorder leads to Warehouse.',
    );
  });

  it('describes a line without an arrow and keeps the own description first', () => {
    const svg = renderFlowchartSvg({
      ...aFlowchart([node('a'), node('b')], [{ id: 'l', from: 'a', to: 'b', arrow: 'none' }]),
      description: 'Two steps.',
    });
    expect(read(svg).querySelector('desc')!.textContent).toBe(
      'Two steps. 2 processes and 1 line. a is joined with b.',
    );
  });
});

/** Elements `a` and `b` in `g`, joined by the line `l`. */
const ANNOTATED_ELEMENTS =
  'kind: flowchart\nversion: 1\nname: A\nnodes:\n  - id: g\n    type: group\n    text: Group\n  - id: a\n    text: A\n    parent: g\n  - id: b\n    text: B\n    parent: g\nlines:\n  - id: l\n    from: a\n    to: b\n    text: goes\n';
const NOTES =
  'annotations:\n  - id: on-element\n    type: note\n    text: About A\n    to: a\n  - id: on-line\n    type: note\n    text: About the line\n    to: l\n    color: red\n  - id: both\n    type: frame\n    name: Phase 1\n    around:\n      - a\n      - b\n';

describe('renderFlowchartSvg and annotations', () => {
  it('draws the notes with their lines and the frames', () => {
    const svg = renderFlowchartSvg(parseFlowchart(ANNOTATED_ELEMENTS + NOTES));

    for (const text of ['About A', 'About the line', 'Phase 1']) expect(svg).toContain(`>${text}<`);
    expect(svg.match(/stroke-dasharray="4 3"/g)).toHaveLength(2);
    expect(svg).toContain('2 notes and 1 frame.');
  });

  it('places a note without a position on no element, label or other note', () => {
    const { elements, labels, annotations } = layoutFlowchart(
      parseFlowchart(ANNOTATED_ELEMENTS + NOTES),
    );
    const notes = [...annotations!.notes.values()];
    const others = [...['a', 'b'].map((id) => elements.get(id)!), ...labels.map(({ box }) => box)];

    notes.forEach((note, i) => {
      for (const other of [...others, ...notes.slice(i + 1)]) {
        const apart =
          note.x >= other.x + other.width ||
          other.x >= note.x + note.width ||
          note.y >= other.y + other.height ||
          other.y >= note.y + note.height;
        expect(apart).toBe(true);
      }
    });
  });

  it('draws a note of a diagram without elements', () => {
    const model = parseFlowchart(
      'kind: flowchart\nversion: 1\nname: A\nannotations:\n  - {id: n, type: note, text: Alone}\n',
    );

    expect(renderFlowchartSvg(model)).toContain('>Alone<');
  });
});
