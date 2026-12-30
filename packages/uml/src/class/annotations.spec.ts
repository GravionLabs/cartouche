import { describe, expect, it } from 'vitest';
import { type Annotation, formatPath } from '@gravionlabs/cartouche-format';
import { type ClassDiagram, addClass, classDiagramKind } from '@gravionlabs/cartouche-uml';

const HEAD = `kind: class-diagram
version: 1
name: Orders
classes:
  - id: order
    name: Order
  - id: line
    name: OrderLine
`;
const TEXT = `${HEAD}annotations:
  - id: why-events
    type: note
    text: Events, because billing may be down.
    to: order
  - id: phase-one
    type: frame
    name: Phase 1
    color: teal
    around:
      - order
      - line
`;
const JSON_TEXT = `{
  "kind": "class-diagram",
  "version": 1,
  "name": "Orders",
  "classes": [
    {
      "id": "order",
      "name": "Order"
    },
    {
      "id": "line",
      "name": "OrderLine"
    }
  ],
  "annotations": [
    {
      "id": "why-events",
      "type": "note",
      "text": "Events, because billing may be down.",
      "to": "order"
    },
    {
      "id": "phase-one",
      "type": "frame",
      "name": "Phase 1",
      "color": "teal",
      "around": [
        "order",
        "line"
      ]
    }
  ]
}
`;

const parse = (text: string) => classDiagramKind.parse(text).model;
const json = async (model: ClassDiagram) => {
  const exporter = classDiagramKind.exporters.find(({ id }) => id === 'json')!;
  return (await exporter.export(model, { baseName: 'a' }))[0]!.content;
};
const support = classDiagramKind.annotations!;

describe('notes and frames of a class diagram', () => {
  it('are written back byte by byte, as YAML and as JSON', async () => {
    expect(classDiagramKind.serialize(parse(TEXT))).toBe(TEXT);
    expect(await json(parse(JSON_TEXT))).toBe(JSON_TEXT);
  });

  it('leave a file without them as it was', () => {
    expect(parse(HEAD)).not.toHaveProperty('annotations');
    expect(classDiagramKind.serialize(parse(HEAD))).toBe(HEAD);
  });

  it('share the ids of the document', () => {
    expect(() => parse(TEXT.replace('id: phase-one', 'id: line'))).toThrow(
      'annotations[1].id "line" is already the id of classes[1]',
    );
  });

  it('may name packages, classes and relations, and nothing else', () => {
    const model = parse(`${HEAD}packages:
  - id: domain
    name: Domain
relations:
  - id: lines
    kind: composition
    from: order
    to: line
annotations:
  - id: known
    type: frame
    around: [domain, order, lines]
  - id: unknown
    type: note
    text: Why
    to: known
`);
    const findings = classDiagramKind
      .validate(model)
      .filter(({ elementId }) => elementId === 'known' || elementId === 'unknown');
    expect(findings).toMatchObject([
      { severity: 'error', code: 'unknown-note-target', path: ['annotations', 1, 'to'] },
    ]);
    expect(support.targets(model)).toEqual(['domain', 'order', 'line', 'lines']);
  });

  it('are found by id and by path', () => {
    const model = parse(TEXT);
    expect(formatPath(classDiagramKind.pathOf(model, 'phase-one')!)).toBe('annotations[1]');
    expect(classDiagramKind.elementAt(model, ['annotations', 0, 'text'])).toBe('why-events');
    expect(classDiagramKind.elementAt(model, ['annotations', 1, 'around', 0])).toBe('phase-one');
    expect(classDiagramKind.pathOf(parse(HEAD), 'phase-one')).toBeUndefined();
    expect(classDiagramKind.elementAt(parse(HEAD), ['annotations', 0])).toBeUndefined();
  });

  it('are read and replaced without knowledge of the kind', () => {
    const model = parse(TEXT);
    const note: Annotation = { id: 'n', type: 'note', text: 'Why' };
    expect(support.list(model).map(({ id }) => id)).toEqual(['why-events', 'phase-one']);
    expect(support.list(parse(HEAD))).toEqual([]);

    expect(classDiagramKind.serialize(support.replace(model, [note]))).toBe(
      `${HEAD}annotations:\n  - id: n\n    type: note\n    text: Why\n`,
    );
    expect(support.replace(model, [])).toStrictEqual(parse(HEAD));
    expect(model).toStrictEqual(parse(TEXT));
  });

  it('keep their ids, and those they miss, from a new class', () => {
    const model = parse(`${HEAD}annotations:
  - id: class-1
    type: note
    text: Why
    to: class-2
  - id: f
    type: frame
    around: [class-3]
`);
    const next = addClass(model, { name: 'New' });
    expect(next.classes.at(-1)!.id).toBe('class-4');
    expect(next.annotations).toBe(model.annotations);
  });
});
