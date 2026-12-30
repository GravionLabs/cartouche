// @vitest-environment jsdom
import {
  type DataFlowDiagram,
  dataFlowDiagramKind,
  type DataFlowElement,
  parseDataFlowDiagram,
  renderDataFlowDiagramSvg,
  layoutDataFlowDiagram,
} from '@gravionlabs/cartouche-dfd';
import type { SvgOptions } from '@gravionlabs/cartouche-format';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import payments from '../../../testdata/data-flow-diagram/payments.dfd.yaml?raw';
import shop from '../../../testdata/data-flow-diagram/shop.dfd.yaml?raw';
import { diagrams } from './testing-diagrams';

// The package has no DOM types; this is what the tests read of the one of jsdom.
interface Element {
  readonly id: string;
  readonly textContent: string | null;
  getAttribute(name: string): string | null;
  querySelector(selector: string): Element | null;
  querySelectorAll(selector: string): Iterable<Element>;
}
declare const DOMParser: new () => {
  parseFromString(text: string, type: 'image/svg+xml'): Element;
};

const read = (svg: string) => new DOMParser().parseFromString(svg, 'image/svg+xml');
const textsIn = (part: Element) =>
  [...part.querySelectorAll('text')].map(({ textContent }) => textContent);
/** What draws the element with a name. */
const groupOf = (svg: string, name: string) =>
  [...read(svg).querySelectorAll('svg > g')].find((group) => textsIn(group)[0] === name)!;
/** The lines of the flows, without the samples of the legend. */
const linesIn = (svg: string) => [...read(svg).querySelectorAll('svg > path')];

const element = (id: string, fields: Partial<DataFlowElement> = {}): DataFlowElement => ({
  id,
  type: 'process',
  name: id,
  ...fields,
});
const aDiagram = (fields: Partial<DataFlowDiagram>): DataFlowDiagram => ({
  ...dataFlowDiagramKind.create('A'),
  ...fields,
});

describe.each(Object.entries({ payments, shop }))('the sample %s', (name, text) => {
  it.each(['light', 'dark'] as const)('is drawn in %s as stored', async (theme) => {
    const svg = dataFlowDiagramKind.svg(parseDataFlowDiagram(text), { theme });
    expect(read(svg).querySelector('parsererror')).toBeNull();
    await expect(svg).toMatchFileSnapshot(
      `../../../testdata/data-flow-diagram/${name}.${theme}.svg`,
    );
  });
});

describe('renderDataFlowDiagramSvg', () => {
  const svg = renderDataFlowDiagramSvg(parseDataFlowDiagram(payments));

  it('draws each type in its usual notation', () => {
    const rect = (name: string) => groupOf(svg, name).querySelector('rect')!;
    expect(rect('Shopper').getAttribute('rx')).toBe('0');
    expect(rect('Settle').getAttribute('rx')).toBe('19');
    for (const name of ['Shopper', 'Settle']) {
      expect(rect(name).getAttribute('stroke')).toBe('#555dad');
      expect(rect(name).getAttribute('stroke-dasharray')).toBeNull();
    }
    expect(rect('Vault').getAttribute('stroke-dasharray')).toBe('12 6');
    expect(rect('Vault').getAttribute('stroke')).toBe('#c76e67');

    // The box of a store has no border, only the lines above and below.
    expect(rect('Card numbers').getAttribute('stroke')).toBeNull();
    const lines = groupOf(svg, 'Card numbers').querySelector('path')!.getAttribute('d')!;
    expect(lines).toMatch(/^M\S+ \S+H\S+M\S+ \S+H\S+$/);
  });

  it('shows name and description on a card, and only the name on a boundary', () => {
    expect(textsIn(groupOf(svg, 'Accept the payment'))).toEqual([
      'Accept the payment',
      'Checks the signature and',
      'the limits of the card.',
    ]);
    const zone = element('zone', { type: 'boundary', description: 'Not shown.' });
    const drawn = renderDataFlowDiagramSvg(aDiagram({ elements: [zone] }));
    expect(textsIn(groupOf(drawn, 'zone'))).toEqual(['zone']);
  });

  it('labels a flow with its text and its protocol below', () => {
    const labels = [...read(svg).querySelectorAll('svg > g')].map(textsIn);
    expect(labels).toContainEqual(['card number', '[mTLS]']);
    expect(labels).toContainEqual(['[ISO 20022]']);
    expect(labels).toContainEqual(['token, amount']);
  });

  it('marks a flow across a boundary by the width of its line and a filled arrow', () => {
    const looks = linesIn(svg).map((line) => [
      line.getAttribute('stroke-width'),
      line.getAttribute('marker-end'),
    ]);
    const crossing = ['3', 'url(#dfd-crossing)'];
    const plain = ['1.5', 'url(#dfd-arrow)'];
    // pay, token, keep, charge, booking, retry, receipt; `lost` leads to nothing.
    expect(looks).toEqual([crossing, crossing, plain, crossing, crossing, plain, crossing]);
    const fill = (id: string) => read(svg).querySelector(`#${id} path`)!.getAttribute('fill');
    expect(fill('dfd-arrow')).toBe('none');
    expect(fill('dfd-crossing')).toBe('#3c3c43');
  });

  it('explains in the legend what the diagram uses, and nothing else', () => {
    expect(textsIn(groupOf(svg, 'Legend'))).toEqual([
      'Legend',
      'External entity',
      'Process',
      'Data store',
      'Trust boundary',
      'Data flow',
      'Data flow across a trust boundary',
    ]);
    const samples = [...groupOf(svg, 'Legend').querySelectorAll('path[marker-end]')];
    expect(samples.map((line) => line.getAttribute('stroke-width'))).toEqual(['1.5', '3']);

    const small = aDiagram({
      elements: [element('a')],
      flows: [{ id: 'f', from: 'a', to: 'nobody' }],
    });
    expect(textsIn(groupOf(renderDataFlowDiagramSvg(small), 'Legend'))).toEqual([
      'Legend',
      'Process',
    ]);
  });

  it('has the name, the text alternative and ids with the prefix, in the theme asked for', () => {
    const diagram = parseDataFlowDiagram(shop);
    const dark = renderDataFlowDiagramSvg(diagram, { theme: 'dark', idPrefix: 'one-' });
    const document = read(dark);
    expect([...document.querySelectorAll('[id]')].map(({ id }) => id)).toEqual([
      'one-title',
      'one-desc',
      'one-dfd-arrow',
      'one-dfd-crossing',
    ]);
    expect(dark).toContain('marker-end="url(#one-dfd-crossing)"');
    expect(dark).toContain('fill="#1b1b1f"');
    expect(document.querySelector('title')!.textContent).toBe('Shop');
    expect(document.querySelector('desc')!.textContent).toBe(
      'What a web shop does with an order. ' +
        '1 external entity, 2 processes, 1 data store and 4 flows in 3 trust boundaries. ' +
        'In Cloud: Take the order and Internal network. ' +
        'In Internal network: Charge the card and Orders. ' +
        'Flow from Customer to Take the order across the trust boundary Cloud: address, cart (HTTPS). ' +
        'Flow from Take the order to Customer across the trust boundary Cloud: order number. ' +
        'Flow from Take the order to Orders across the trust boundary Internal network: (SQL over TLS). ' +
        'Flow from Orders to Charge the card.',
    );
    expect(renderDataFlowDiagramSvg(diagram, { theme: 'auto' })).toContain('prefers-color-scheme');
    const backgrounds = (options: SvgOptions) =>
      [...read(renderDataFlowDiagramSvg(diagram, options)).querySelectorAll('svg > rect')].length;
    expect([backgrounds({}), backgrounds({ background: 'none' })]).toEqual([1, 0]);
  });

  it('names every boundary a flow crosses in the text alternative', () => {
    expect(read(svg).querySelector('desc')!.textContent).toContain(
      'across the trust boundaries Internet zone, Card network and Vault: card number (mTLS).',
    );
  });

  it('escapes the text of the document and draws an empty one', () => {
    const name = `<script>&"'`;
    const escaped = renderDataFlowDiagramSvg(
      aDiagram({
        name,
        elements: [
          element('a', { name, description: name }),
          element('b', { name, type: 'boundary' }),
        ],
        flows: [{ id: 'f', from: 'a', to: 'b', text: name, protocol: name }],
      }),
      { idPrefix: '"><script>' },
    );
    expect(escaped).not.toContain('<script>');
    expect(read(escaped).querySelector('parsererror')).toBeNull();
    const empty = renderDataFlowDiagramSvg(aDiagram({}));
    expect(empty).toContain('viewBox="0 0 48 48"');
    expect(empty).toContain('An empty data flow diagram.');
    expect(empty).not.toContain('Legend');
  });

  it('draws any diagram, the same every time, also with circles of parents', () => {
    fc.assert(
      fc.property(diagrams, (model) => {
        const first = renderDataFlowDiagramSvg(model);
        expect(read(first).querySelector('parsererror')).toBeNull();
        expect(renderDataFlowDiagramSvg(model)).toBe(first);
      }),
      { numRuns: 100 },
    );
  }, 30_000);
});

/** Elements `a` and `b` in `g`, joined by the line `l`. */
const ANNOTATED_ELEMENTS =
  'kind: data-flow-diagram\nversion: 1\nname: A\nelements:\n  - id: g\n    type: boundary\n    name: Group\n  - id: a\n    name: A\n    parent: g\n  - id: b\n    name: B\n    parent: g\nflows:\n  - id: l\n    from: a\n    to: b\n    text: goes\n';
const NOTES =
  'annotations:\n  - id: on-element\n    type: note\n    text: About A\n    to: a\n  - id: on-line\n    type: note\n    text: About the line\n    to: l\n    color: red\n  - id: both\n    type: frame\n    name: Phase 1\n    around:\n      - a\n      - b\n';

describe('renderDataFlowDiagramSvg and annotations', () => {
  it('draws the notes with their lines and the frames', () => {
    const svg = renderDataFlowDiagramSvg(parseDataFlowDiagram(ANNOTATED_ELEMENTS + NOTES));

    for (const text of ['About A', 'About the line', 'Phase 1']) expect(svg).toContain(`>${text}<`);
    expect(svg.match(/stroke-dasharray="4 3"/g)).toHaveLength(2);
    expect(svg).toContain('2 notes and 1 frame.');
  });

  it('places a note without a position on no element, label or other note', () => {
    const { elements, labels, annotations } = layoutDataFlowDiagram(
      parseDataFlowDiagram(ANNOTATED_ELEMENTS + NOTES),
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
    const model = parseDataFlowDiagram(
      'kind: data-flow-diagram\nversion: 1\nname: A\nannotations:\n  - {id: n, type: note, text: Alone}\n',
    );

    expect(renderDataFlowDiagramSvg(model)).toContain('>Alone<');
  });

  it('keeps the legend below the notes, also below one with a position', () => {
    const placed = '  - {id: far, type: note, text: Far, position: {x: 0, y: 900}}\n';
    const { elements, legend, bounds } = layoutDataFlowDiagram(
      parseDataFlowDiagram(ANNOTATED_ELEMENTS + NOTES + placed),
    );

    for (const id of ['on-element', 'on-line', 'both', 'far']) {
      const { y, height } = elements.get(id)!;
      expect(y + height).toBeLessThan(legend!.box.y);
    }
    expect(legend!.box.y + legend!.box.height).toBeLessThanOrEqual(bounds.y + bounds.height);
  });
});
