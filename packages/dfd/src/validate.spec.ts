import { parseDataFlowDiagram } from '@gravionlabs/cartouche-dfd';
import { describe, expect, it } from 'vitest';
import { dataFlowDiagramKind } from './kind';
import type { DataFlow, DataFlowDiagram, DataFlowElement } from './model';
import { shop } from './testing-diagrams-shop';
import { validateDataFlowDiagram } from './validate';

const process = (id: string, more: Partial<DataFlowElement> = {}): DataFlowElement => ({
  id,
  type: 'process',
  name: id.toUpperCase(),
  ...more,
});
const diagram = (elements: DataFlowElement[], flows: DataFlow[] = []): DataFlowDiagram => ({
  ...dataFlowDiagramKind.create('Test'),
  elements,
  flows,
});
/** `code elementId`, without the findings on processes that are not fed or feed nothing. */
const found = (d: DataFlowDiagram) =>
  validateDataFlowDiagram(d)
    .filter((f) => !f.code.startsWith('process-without'))
    .map((f) => `${f.code} ${f.elementId}`);
const flow = (id: string, from: string, to: string, text?: string): DataFlow => ({
  id,
  from,
  to,
  ...(text === undefined ? {} : { text }),
});

describe('the findings of a data flow diagram', () => {
  it('are none for a sound or an empty one', () => {
    expect(validateDataFlowDiagram(shop)).toEqual([]);
    expect(validateDataFlowDiagram(diagram([]))).toEqual([]);
  });

  it('report a flow end that is unknown or a boundary, with its path', () => {
    const d = diagram(
      [process('a'), process('zone', { type: 'boundary' })],
      [flow('lost', 'nothing', 'a'), flow('wall', 'a', 'zone')],
    );
    expect(found(d)).toEqual(['unknown-element lost', 'boundary-flow wall']);
    expect(validateDataFlowDiagram(d).map((f) => [f.severity, f.path])).toEqual([
      ['error', ['flows', 0, 'from']],
      ['error', ['flows', 1, 'to']],
    ]);
  });

  it('report a parent that is unknown or no boundary', () => {
    const d = diagram([
      process('a', { parent: 'nothing' }),
      process('b', { type: 'store', parent: 'a' }),
    ]);
    expect(found(d)).toEqual([
      'unknown-parent a',
      'parent-not-boundary b',
      'element-without-flow b',
    ]);
  });

  it('report a circle of boundaries once, and one that lies in itself', () => {
    const d = diagram([
      process('a', { type: 'boundary', parent: 'b' }),
      process('b', { type: 'boundary', parent: 'a' }),
      process('c', { type: 'boundary', parent: 'c' }),
    ]);
    expect(found(d)).toEqual(['parent-cycle a', 'parent-cycle c']);
  });

  it.each([
    ['store', 'store'],
    ['store', 'external'],
    ['external', 'external'],
  ] as const)('warn of a flow from a %s to a %s', (from, to) => {
    const d = diagram(
      [process('a', { type: from }), process('b', { type: to })],
      [flow('f', 'a', 'b')],
    );
    expect(validateDataFlowDiagram(d)).toEqual([
      expect.objectContaining({ code: 'flow-without-process', severity: 'warning' }),
    ]);
  });

  it('warn of a process without an incoming or an outgoing flow', () => {
    const d = diagram([process('a'), process('b'), process('alone')], [flow('f', 'a', 'b')]);
    expect(validateDataFlowDiagram(d).map((f) => `${f.code} ${f.elementId}`)).toEqual([
      'process-without-incoming a',
      'process-without-outgoing b',
      'process-without-incoming alone',
      'process-without-outgoing alone',
    ]);
  });

  it('warn of a store or external entity without a flow, not of a boundary', () => {
    const d = diagram([
      process('s', { type: 'store' }),
      process('e', { type: 'external' }),
      process('z', { type: 'boundary' }),
    ]);
    expect(found(d)).toEqual(['element-without-flow s', 'element-without-flow e']);
  });

  it('warn of the later of two flows with the same ends and text', () => {
    const d = diagram(
      [process('a'), process('b')],
      [
        flow('one', 'a', 'b', 'x'),
        flow('other', 'a', 'b', 'y'),
        flow('back', 'b', 'a', 'x'),
        flow('again', 'a', 'b', 'x'),
        flow('bare', 'a', 'b'),
        { ...flow('bare-2', 'a', 'b'), protocol: 'HTTPS' },
      ],
    );
    expect(found(d)).toEqual(['duplicate-flow again', 'duplicate-flow bare-2']);
  });

  it('are those of the kind', () => {
    const d = diagram([process('s', { type: 'store' })]);
    expect(dataFlowDiagramKind.validate(d)).toEqual(validateDataFlowDiagram(d));
  });
});

/** Elements `a` and `b` in `g`, joined by the line `l`. */
const ANNOTATED_ELEMENTS =
  'kind: data-flow-diagram\nversion: 1\nname: A\nelements:\n  - id: g\n    type: boundary\n    name: Group\n  - id: a\n    name: A\n    parent: g\n  - id: b\n    name: B\n    parent: g\nflows:\n  - id: l\n    from: a\n    to: b\n    text: goes\n';
const NOTES =
  'annotations:\n  - id: on-element\n    type: note\n    text: About A\n    to: a\n  - id: on-line\n    type: note\n    text: About the line\n    to: l\n    color: red\n  - id: both\n    type: frame\n    name: Phase 1\n    around:\n      - a\n      - b\n';

describe('validateDataFlowDiagram and annotations', () => {
  it('accepts notes and frames of elements and lines', () => {
    const codes = validateDataFlowDiagram(parseDataFlowDiagram(ANNOTATED_ELEMENTS + NOTES)).map(
      ({ code }) => code,
    );

    expect(codes.filter((code) => code.includes('note') || code.includes('frame'))).toEqual([]);
  });

  it('reports unknown and repeated targets', () => {
    const model = parseDataFlowDiagram(
      `${ANNOTATED_ELEMENTS}annotations:\n` +
        '  - {id: n, type: note, text: T, to: gone}\n' +
        '  - {id: f, type: frame, around: [a, a, n]}\n',
    );

    expect(
      validateDataFlowDiagram(model)
        .filter((finding) => finding.path[0] === 'annotations')
        .map(({ code, severity, elementId, path }) => [code, severity, elementId, path]),
    ).toEqual([
      ['unknown-note-target', 'error', 'n', ['annotations', 0, 'to']],
      ['repeated-frame-element', 'warning', 'f', ['annotations', 1, 'around', 1]],
      ['unknown-frame-element', 'error', 'f', ['annotations', 1, 'around', 2]],
    ]);
  });
});
