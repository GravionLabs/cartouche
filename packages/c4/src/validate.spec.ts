import { c4DiagramKind, parseC4Diagram, validateC4Diagram } from '@gravionlabs/cartouche-c4';
import { describe, expect, it } from 'vitest';
import { shop } from './testing-diagrams-shop';

const findings = (body: string) =>
  validateC4Diagram(parseC4Diagram(`kind: c4-diagram\nversion: 1\nname: A\n${body}`)).map(
    ({ severity, code, elementId, path }) => [severity, code, elementId, path.join('.')],
  );

describe('findings of C4 diagrams', () => {
  it('says nothing about a sound diagram, or an empty one', () => {
    expect(validateC4Diagram(shop)).toEqual([]);
    expect(findings('')).toEqual([]);
  });

  it('refuses a relation from or to what is unknown or a boundary', () => {
    expect(
      findings(`elements:
  - { id: a, name: A }
  - { id: b, type: boundary, name: B }
  - { id: c, name: C, parent: b }
relations:
  - { id: r, from: a, to: nothing, text: t }
  - { id: s, from: b, to: c, text: t }
  - { id: u, from: c, to: b, text: t }
`),
    ).toEqual([
      ['error', 'unknown-element', 'r', 'relations.0.to'],
      ['error', 'boundary-relation', 's', 'relations.1.from'],
      ['error', 'boundary-relation', 'u', 'relations.2.to'],
    ]);
  });

  it('refuses a parent that does not exist or is no boundary', () => {
    expect(
      findings(`elements:
  - { id: a, name: A, parent: nothing }
  - { id: b, name: B }
  - { id: c, name: C, parent: b }
`),
    ).toEqual([
      ['error', 'unknown-parent', 'a', 'elements.0.parent'],
      ['error', 'parent-not-boundary', 'c', 'elements.2.parent'],
    ]);
  });

  it('reports each circle of boundaries once, with its names', () => {
    const text = `kind: c4-diagram
version: 1
name: A
elements:
  - { id: in, name: In, parent: a }
  - { id: a, type: boundary, name: A, parent: b }
  - { id: b, type: boundary, name: B, parent: a }
  - { id: self, type: boundary, name: Self, parent: self }
`;
    expect(validateC4Diagram(parseC4Diagram(text))).toMatchObject([
      { code: 'parent-cycle', elementId: 'a', message: expect.stringContaining('A → B → A') },
      { code: 'parent-cycle', elementId: 'self', message: expect.stringContaining('Self → Self') },
    ]);
  });

  it('warns of a relation without a text', () => {
    expect(
      findings(`elements:
  - { id: a, name: A }
relations:
  - { id: r, from: a, to: a }
  - { id: s, from: a, to: a, text: '' }
`),
    ).toEqual([
      ['warning', 'relation-without-text', 'r', 'relations.0'],
      ['warning', 'relation-without-text', 's', 'relations.1'],
    ]);
  });

  it('warns of a person, system or container without a relation, if there are relations', () => {
    const elements = `elements:
  - { id: p, type: person, name: P }
  - { id: s, name: S }
  - { id: c, type: container, name: C, parent: b }
  - { id: b, type: boundary, name: B }
  - { id: a, name: A }
`;
    expect(findings(elements)).toEqual([]);
    expect(findings(`${elements}relations:\n  - { id: r, from: a, to: a, text: t }\n`)).toEqual([
      ['warning', 'element-without-relation', 'p', 'elements.0'],
      ['warning', 'element-without-relation', 's', 'elements.1'],
      ['warning', 'element-without-relation', 'c', 'elements.2'],
    ]);
  });

  it('warns of the later of two elements with one name, whatever and wherever they are', () => {
    expect(
      findings(`elements:
  - { id: a, type: person, name: Shop }
  - { id: b, type: boundary, name: Shop }
  - { id: c, name: Shop, parent: b }
`),
    ).toEqual([
      ['warning', 'duplicate-element-name', 'b', 'elements.1.name'],
      ['warning', 'duplicate-element-name', 'c', 'elements.2.name'],
    ]);
  });

  it('warns of an empty boundary', () => {
    expect(findings('elements:\n  - { id: b, type: boundary, name: B }\n')).toEqual([
      ['warning', 'empty-boundary', 'b', 'elements.0'],
    ]);
  });

  it('is what the kind reports', () => {
    const model = { ...shop, relations: [{ id: 'r', from: 'web', to: 'x' }] };
    expect(c4DiagramKind.validate(model)).toEqual(validateC4Diagram(model));
    expect(c4DiagramKind.validate(model)).not.toEqual([]);
  });

  it('gives a path the kind knows for every finding', () => {
    const model = { ...shop, relations: [{ id: 'r', from: 'company', to: 'x' }] };
    for (const { elementId, path } of validateC4Diagram(model)) {
      expect(path.slice(0, 2)).toEqual(c4DiagramKind.pathOf(model, elementId));
    }
  });
});

/** Elements `a` and `b` in `g`, joined by the line `l`. */
const ANNOTATED_ELEMENTS =
  'kind: c4-diagram\nversion: 1\nname: A\nelements:\n  - id: g\n    type: boundary\n    name: Group\n  - id: a\n    name: A\n    parent: g\n  - id: b\n    name: B\n    parent: g\nrelations:\n  - id: l\n    from: a\n    to: b\n    text: goes\n';
const NOTES =
  'annotations:\n  - id: on-element\n    type: note\n    text: About A\n    to: a\n  - id: on-line\n    type: note\n    text: About the line\n    to: l\n    color: red\n  - id: both\n    type: frame\n    name: Phase 1\n    around:\n      - a\n      - b\n';

describe('validateC4Diagram and annotations', () => {
  it('accepts notes and frames of elements and lines', () => {
    const codes = validateC4Diagram(parseC4Diagram(ANNOTATED_ELEMENTS + NOTES)).map(
      ({ code }) => code,
    );

    expect(codes.filter((code) => code.includes('note') || code.includes('frame'))).toEqual([]);
  });

  it('reports unknown and repeated targets', () => {
    const model = parseC4Diagram(
      `${ANNOTATED_ELEMENTS}annotations:\n` +
        '  - {id: n, type: note, text: T, to: gone}\n' +
        '  - {id: f, type: frame, around: [a, a, n]}\n',
    );

    expect(
      validateC4Diagram(model)
        .filter((finding) => finding.path[0] === 'annotations')
        .map(({ code, severity, elementId, path }) => [code, severity, elementId, path]),
    ).toEqual([
      ['unknown-note-target', 'error', 'n', ['annotations', 0, 'to']],
      ['repeated-frame-element', 'warning', 'f', ['annotations', 1, 'around', 1]],
      ['unknown-frame-element', 'error', 'f', ['annotations', 1, 'around', 2]],
    ]);
  });
});
