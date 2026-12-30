// @vitest-environment jsdom
import {
  parseSequenceDiagram,
  renderSequenceDiagramDiffSvg,
  renderSequenceDiagramSvg,
} from '@gravionlabs/cartouche-uml';
import { describe, expect, it } from 'vitest';

// The package has no DOM types; this is what the tests read of the one of jsdom.
interface Element {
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
const groupOf = (svg: string, content: string) =>
  all(svg, 'svg > g').find((g) =>
    [...g.querySelectorAll('text')].some((text) => text.textContent === content),
  )!;
/** The signs of the element that shows a text. */
const signsOf = (svg: string, content: string) =>
  [...groupOf(svg, content).querySelectorAll('g[class^="sign-"]')].map((g) =>
    g.getAttribute('class'),
  );

const diagram = (body: string) =>
  parseSequenceDiagram(`kind: sequence-diagram\nversion: 1\nname: Order\n${body}`);

const OLD = diagram(`participants:
  - { id: a, name: Customer, kind: actor }
  - { id: s, name: Shop, kind: participant }
  - { id: m, name: Mail, kind: participant }
messages:
  - { id: m1, from: a, to: s, text: order, kind: sync, activate: true }
  - { id: m2, from: s, to: m, text: notify, kind: async }
  - fragment: alt
    label: paid
    messages:
      - { id: m3, from: s, to: a, text: receipt, kind: reply }
    else:
      - label: unpaid
        messages:
          - { id: m4, from: s, to: a, text: reminder, kind: async }
notes:
  - { on: m, after: m2, text: by mail }
`);
const NEW = diagram(`participants:
  - { id: a, name: Customer, kind: actor }
  - { id: s, name: Shop, kind: participant }
  - { id: p, name: Payment, kind: control }
messages:
  - { id: m1, from: a, to: s, text: order goods, kind: sync, activate: true }
  - { id: m5, from: s, to: p, text: charge, kind: sync }
  - fragment: alt
    label: paid
    messages:
      - { id: m3, from: s, to: a, text: receipt, kind: reply }
`);

describe('renderSequenceDiagramDiffSvg', () => {
  const svg = renderSequenceDiagramDiffSvg(OLD, NEW);

  it('marks the single message, participant and note', () => {
    expect(signsOf(svg, 'order goods')).toEqual(['sign-changed']);
    expect(signsOf(svg, 'charge')).toEqual(['sign-added']);
    expect(signsOf(svg, 'notify')).toEqual(['sign-removed']);
    expect(signsOf(svg, 'Payment')).toEqual(['sign-added']);
    expect(signsOf(svg, 'Mail')).toEqual(['sign-removed']);
    expect(signsOf(svg, 'by mail')).toEqual(['sign-removed']);
    expect(signsOf(svg, 'receipt')).toEqual([]);
    expect(groupOf(svg, 'receipt').querySelector('text')!.getAttribute('fill')).toBe('#67676c');
  });

  it('draws what was removed dashed, a removed branch where it was', () => {
    for (const message of ['notify', 'reminder']) {
      const line = groupOf(svg, message).querySelector('path')!;
      expect(line.getAttribute('stroke')).toBe('#c62828');
      expect(line.getAttribute('stroke-dasharray')).toBe('3 3');
    }
    const frame = groupOf(svg, '[unpaid]');
    expect([...frame.querySelectorAll('g[class^="sign-"]')].map((g) => g.getAttribute('class')))
      // The branch and the frame, whose branches changed.
      .toEqual(['sign-removed', 'sign-changed']);
  });

  /** An `alt` with a branch for each label, each with one message. */
  const alt = (...labels: string[]) => {
    const branches = labels.map(
      (label) =>
        `label: ${label}, messages: [{ id: ${label}, from: a, to: a, text: do ${label}, kind: sync }]`,
    );
    const [first, ...others] = branches;
    return diagram(`participants:
  - { id: a, name: A, kind: participant }
messages:
  - { fragment: alt, ${first}, else: [${others.map((branch) => `{ ${branch} }`).join(', ')}] }
`);
  };
  /** The height of a text in the picture. */
  const heightOf = (svg: string, content: string) =>
    Number(
      all(svg, 'text')
        .find((text) => text.textContent === content)!
        .getAttribute('y'),
    );
  /** The color and dashes of the lines above the marked branches. */
  const branchLines = (svg: string) =>
    all(svg, 'svg > g > path[stroke-dasharray]')
      .filter((path) => /^M[\d.]+ [\d.]+H[\d.]+$/.test(path.getAttribute('d')!))
      .map((path) => [path.getAttribute('stroke'), path.getAttribute('stroke-dasharray')]);

  it.each([
    ['middle', ['one', 'three']],
    ['first', ['two', 'three']],
  ])('puts a removed %s branch back where it was', (_, left) => {
    const svg = renderSequenceDiagramDiffSvg(alt('one', 'two', 'three'), alt(...left));

    const heights = ['do one', 'do two', 'do three'].map((text) => heightOf(svg, text));
    expect(heights).toEqual([...heights].sort((a, b) => a - b));
    expect(branchLines(svg).filter(([color]) => color === '#c62828')).toEqual([['#c62828', '3 3']]);
  });

  it.each([
    ['first', ['two'], ['one', 'two']],
    ['further', ['one'], ['one', 'two']],
  ])('marks an added %s branch', (_, old, now) => {
    const svg = renderSequenceDiagramDiffSvg(alt(...old), alt(...now));

    expect(branchLines(svg).filter(([color]) => color === '#1a7f37')).toEqual([['#1a7f37', '6 4']]);
    const frame = all(svg, 'svg > g').find((g) =>
      [...g.querySelectorAll('text')].some((text) => text.textContent === 'alt'),
    )!;
    expect([...frame.querySelectorAll('g[class^="sign-"]')].map((g) => g.getAttribute('class')))
      // The branch and the frame.
      .toEqual(['sign-added', 'sign-changed']);
  });

  it('marks an added branch without messages', () => {
    const labelled = (branches: string) =>
      diagram(`participants:
  - { id: a, name: A, kind: participant }
messages:
  - fragment: alt
    label: paid
    messages: []
    else:${branches}
`);
    const svg = renderSequenceDiagramDiffSvg(
      labelled(`
      - { label: unpaid, messages: [] }`),
      labelled(`
      - { label: unpaid, messages: [] }
      - { label: late, messages: [] }`),
    );

    expect(branchLines(svg).filter(([color]) => color === '#1a7f37')).toEqual([['#1a7f37', '6 4']]);
  });

  it('lets a removed first branch have no effect on the activations', () => {
    const critical = (first: string) =>
      diagram(`participants:
  - { id: a, name: A, kind: participant }
  - { id: b, name: B, kind: participant }
messages:
  - { id: m1, from: a, to: b, kind: sync, activate: true }
  - fragment: critical${first}
  - { id: m3, from: a, to: b, kind: async }
`);
    const lock = `
    label: lock
    messages:
      - { id: m2, from: b, to: a, kind: reply }`;
    const now = critical(`${lock}`);
    const old = critical(`
    label: gone
    messages: []
    else:
      - label: lock
        messages:
          - { id: m2, from: b, to: a, kind: reply }`);
    const bar = (svg: string) => all(svg, 'svg > rect[width="10"]')[0]!;
    const length = (svg: string) =>
      Number(bar(svg).getAttribute('height')) + Number(bar(svg).getAttribute('y'));
    const diff = renderSequenceDiagramDiffSvg(old, now);

    // The reply of the branch that always runs ends the activation, above the message after it.
    expect(length(diff)).toBeLessThan(
      Number(
        all(diff, 'svg > g > path[marker-end]')
          .at(-1)!
          .getAttribute('d')!
          .split(' ')[1]!
          .split('H')[0],
      ),
    );
  });

  it('lets what was removed have no effect on the activations', () => {
    const bars = (text: string) => all(text, 'svg > rect[width="10"]').length;
    const removedReply = renderSequenceDiagramDiffSvg(
      diagram(`participants:
  - { id: a, name: A, kind: participant }
  - { id: b, name: B, kind: participant }
messages:
  - { id: m1, from: a, to: b, kind: sync, activate: true }
  - { id: m2, from: b, to: a, kind: destroy }
`),
      diagram(`participants:
  - { id: a, name: A, kind: participant }
  - { id: b, name: B, kind: participant }
messages:
  - { id: m1, from: a, to: b, kind: sync, activate: true }
`),
    );

    expect(bars(removedReply)).toBe(1);
    const [, lifeline] = all(removedReply, 'svg > path[stroke-dasharray="4 4"]');
    const [first] = all(removedReply, 'svg > path[stroke-dasharray="4 4"]');
    expect(lifeline!.getAttribute('d')!.split('V')[1]).toBe(
      first!.getAttribute('d')!.split('V')[1],
    );
  });

  it('has a legend and sums up the changes in its text alternative', () => {
    expect(all(svg, '.legend text').map((t) => t.textContent)).toEqual([
      'added',
      'removed',
      'changed',
    ]);
    expect(read(svg).querySelector('desc')!.textContent).toContain('removed message "notify"');
  });

  it('is the plain diagram without a difference', () => {
    expect(renderSequenceDiagramDiffSvg(NEW, NEW, { theme: 'dark' })).toBe(
      renderSequenceDiagramSvg(NEW, { theme: 'dark' }),
    );
  });

  it.each(['light', 'dark'] as const)('matches the checked %s picture', async (theme) => {
    await expect(renderSequenceDiagramDiffSvg(OLD, NEW, { theme })).toMatchFileSnapshot(
      `__snapshots__/diff-${theme}.svg`,
    );
  });
});

describe('removed notes of a sequence diagram', () => {
  it('lead to the removed participant and message', () => {
    const header = 'kind: sequence-diagram\nversion: 1\nname: A\n';
    const old = parseSequenceDiagram(`${header}participants:
  - { id: a, name: Ann, kind: actor }
  - { id: b, name: Bob, kind: control }
messages:
  - { id: m, from: a, to: b, kind: sync }
annotations:
  - { id: p, type: note, text: About Bob, to: b }
  - { id: q, type: note, text: About the call, to: m }
`);
    const now = parseSequenceDiagram(
      `${header}participants:\n  - { id: a, name: Ann, kind: actor }\n`,
    );
    const svg = renderSequenceDiagramDiffSvg(old, now);

    // The line of each note to what it is about, dashed as what is removed.
    const lines =
      /<g><path d="M[^"]+" fill="none" stroke="#c62828" stroke-dasharray="3 3"\/><\/g>/g;
    expect(svg.match(lines)).toHaveLength(2);
    expect(svg).toContain('>About Bob<');
    expect(svg).toContain('>About the call<');
  });
});
