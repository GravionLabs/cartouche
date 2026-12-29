// @vitest-environment jsdom
import {
  type Flowchart,
  flowchartKind,
  type FlowchartLine,
  type FlowchartNode,
  parseFlowchart,
  renderFlowchartSvg,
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
