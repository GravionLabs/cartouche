// Notes and frames in every kind of UML diagram that has them: each calls the shared functions in its
// reader, writer, checks, layout and drawing, and a kind that leaves one out fails here.

import { describe, expect, it } from 'vitest';
import type { Annotation, DiagramKind, Rect } from '@gravionlabs/cartouche-format';
import * as uml from '@gravionlabs/cartouche-uml';
import {
  addComponentElement,
  type ComponentDiagram,
  addDeploymentElement,
  type DeploymentDiagram,
  addUseCaseElement,
  type UseCaseDiagram,
  componentDiagramKind,
  deploymentDiagramKind,
  useCaseDiagramKind,
} from '@gravionlabs/cartouche-uml';
import { layoutComponentDiagram } from './component/layout';
import { drawComponentRelations } from './component/relations';

/** What the models of these kinds share. */
interface Model {
  readonly elements: readonly { readonly id: string }[];
  readonly annotations?: readonly Annotation[];
}

interface Case {
  readonly kind: DiagramKind<Model>;
  /** The file without notes and frames. */
  readonly head: string;
  /** An element that others lie in, one in it, one outside and a relation. */
  readonly holder: string;
  readonly inner: string;
  readonly outer: string;
  readonly line: string;
  /** Adds an element whose id would be `new`. */
  readonly add: (model: Model) => Model;
}

const CASES: readonly Case[] = [
  {
    kind: componentDiagramKind as unknown as DiagramKind<Model>,
    head: `kind: component-diagram
version: 1
name: Shop
elements:
  - id: backend
    type: package
    name: Backend
  - id: orders
    name: Orders
    parent: backend
  - id: database
    name: Database
    parent: backend
  - id: web
    name: Web
relations:
  - id: uses
    kind: depends-on
    from: web
    to: orders
    label: calls
`,
    holder: 'backend',
    inner: 'orders',
    outer: 'web',
    line: 'uses',
    add: (model) => addComponentElement(model as ComponentDiagram, { name: 'new' }),
  },
  {
    kind: useCaseDiagramKind as unknown as DiagramKind<Model>,
    head: `kind: use-case-diagram
version: 1
name: Shop
elements:
  - id: shop
    type: system
    name: Web shop
  - id: order
    name: Place an order
    parent: shop
  - id: pay
    name: Pay
    parent: shop
  - id: customer
    type: actor
    name: Customer
relations:
  - id: uses
    kind: association
    from: customer
    to: order
    label: buys
`,
    holder: 'shop',
    inner: 'order',
    outer: 'customer',
    line: 'uses',
    add: (model) => addUseCaseElement(model as UseCaseDiagram, { name: 'new' }),
  },
  {
    kind: deploymentDiagramKind as unknown as DiagramKind<Model>,
    head: `kind: deployment-diagram
version: 1
name: Shop
elements:
  - id: server
    name: Server
  - id: api
    type: artifact
    name: api.jar
    parent: server
  - id: worker
    type: artifact
    name: worker.jar
    parent: server
  - id: client
    name: Client
relations:
  - id: uses
    kind: communication-path
    from: client
    to: server
    label: HTTPS
`,
    holder: 'server',
    inner: 'api',
    outer: 'client',
    line: 'uses',
    add: (model) => addDeploymentElement(model as DeploymentDiagram, { name: 'new' }),
  },
];

const annotated = ({ head, holder, outer, line }: Case) => `${head}annotations:
  - id: why
    type: note
    text: Why this element
    to: ${outer}
  - id: how
    type: note
    text: How this line
    to: ${line}
  - id: phase
    type: frame
    name: Phase 1
    color: teal
    around:
      - ${holder}
      - ${outer}
`;

const json = async (kind: DiagramKind<Model>, model: Model) => {
  const exporter = kind.exporters.find(({ id }) => id === 'json')!;
  return (await exporter.export(model, { baseName: 'a' }))[0]!.content as string;
};

const overlap = (a: Rect, b: Rect) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const inside = (outer: Rect, inner: Rect) =>
  inner.x >= outer.x &&
  inner.y >= outer.y &&
  inner.x + inner.width <= outer.x + outer.width &&
  inner.y + inner.height <= outer.y + outer.height;

/** The kinds with notes and frames that have a spec of their own for them. */
const OWN_SPEC = ['class-diagram', 'sequence-diagram', 'state-diagram', 'activity-diagram'];

it('are in these kinds and those with a spec of their own', () => {
  const annotated = Object.entries(uml)
    .filter(([name]) => name.endsWith('DiagramKind'))
    .map(([, kind]) => kind as DiagramKind<unknown>)
    .filter((kind) => kind.annotations)
    .map(({ id }) => id);
  expect(annotated.sort()).toEqual([...OWN_SPEC, ...CASES.map(({ kind }) => kind.id)].sort());
});

describe.each(CASES.map((c) => [c.kind.id, c] as const))('notes and frames of a %s', (_id, c) => {
  const { kind, head, holder, inner, outer, line } = c;
  const parse = (text: string) => kind.parse(text).model;
  const model = parse(annotated(c));

  it('are written back byte by byte, as YAML and as JSON', async () => {
    expect(kind.serialize(model)).toBe(annotated(c));
    const written = await json(kind, model);
    expect(await json(kind, parse(written))).toBe(written);
    expect(JSON.parse(written).annotations).toHaveLength(3);
    expect(kind.serialize(parse(head))).toBe(head);
  });

  it('are checked, and may name elements and relations', () => {
    expect(kind.validate(model)).toEqual(kind.validate(parse(head)));
    const wrong = parse(
      `${head}annotations:\n  - id: n\n    type: note\n    text: N\n    to: gone\n` +
        `  - id: f\n    type: frame\n    around: [${inner}, ${inner}, lost]\n`,
    );
    const codes = kind
      .validate(wrong)
      .filter(({ elementId }) => elementId === 'n' || elementId === 'f')
      .map(({ code }) => code);
    expect(codes).toEqual([
      'unknown-note-target',
      'repeated-frame-element',
      'unknown-frame-element',
    ]);
  });

  it('are found by id and by path', () => {
    expect(kind.pathOf(model, 'phase')).toEqual(['annotations', 2]);
    expect(kind.elementAt(model, ['annotations', 0, 'text'])).toBe('why');
    expect(kind.pathOf(parse(head), 'phase')).toBeUndefined();
    expect(kind.elementAt(parse(head), ['annotations', 0])).toBeUndefined();
  });

  it('are drawn with their lines, and a note covers no element and no label', () => {
    const svg = kind.svg(model, {});
    expect(svg).toContain('Why this');
    expect(svg).toContain('How this line');
    expect(svg).toContain('Phase 1');
    expect(svg.match(/stroke-dasharray="4 3"/g)).toHaveLength(2);
    expect(svg).toContain('2 notes and 1 frame.');

    const { elements, annotations, bounds } = kind.layout(model);
    const without = kind.layout(parse(head));
    expect(without.annotations).toBeUndefined();
    for (const [id, rect] of without.elements) expect(elements.get(id)).toEqual(rect);
    for (const note of annotations!.notes.values()) {
      expect(inside(bounds, note)).toBe(true);
      const covered = [...without.elements].filter(
        ([id, rect]) => id !== line && id !== holder && overlap(note, rect),
      );
      expect(covered).toEqual([]);
      // Of an element that holds others, its heading stays free.
      expect(overlap(note, { ...elements.get(holder)!, height: 20 })).toBe(false);
    }
  });

  it('enclose all of an element that holds others', () => {
    const { elements, annotations } = kind.layout(model);
    const { box } = annotations!.frames.get('phase')!;
    const within = kind.layout(parse(head)).elements;
    for (const id of [holder, inner, outer]) expect(inside(box, within.get(id)!)).toBe(true);
    expect(elements.get('phase')).toEqual(box);
  });

  it('keep their ids, and those they miss, from a new element', () => {
    const next = c.add(
      parse(`${head}annotations:\n  - id: new\n    type: note\n    text: N\n    to: new-2\n`),
    );
    expect(next.elements.at(-1)!.id).toBe('new-3');
    expect(kind.annotations!.list(next)).toHaveLength(1);
  });

  it('go with the part of the diagram that they are about', () => {
    const part = kind.part!(model, [outer])!;
    expect(part.annotations!.map(({ id }) => id)).toEqual(['why']);
    expect(part.annotations![0]).toHaveProperty('position', {
      x: kind.layout(model).elements.get('why')!.x,
      y: kind.layout(model).elements.get('why')!.y,
    });
    expect(kind.part!(parse(head), [outer])).not.toHaveProperty('annotations');
    // The relation, with the note on it, and the frame need all that they are about.
    const both = kind.part!(model, [holder, outer])!;
    expect(both.annotations!.map(({ id }) => id)).toEqual(['why', 'how', 'phase']);
    expect(both.annotations![2]).toHaveProperty('around', [holder, outer]);
  });

  it('are drawn alone when they are selected, a frame with its elements', () => {
    const ids = (part: Model) => new Set(part.elements.map(({ id }) => id));
    const framed = kind.part!(model, ['phase'])!;
    expect(ids(framed)).toEqual(ids(kind.part!(model, [holder, outer])!));
    expect(framed.annotations!.map(({ id }) => id)).toContain('phase');

    const free = kind.part!(model, ['why'])!;
    expect(free.elements).toEqual([]);
    expect(free.annotations![0]).not.toHaveProperty('to');
    expect(kind.svg(free, {})).toContain('Why this element');
  });

  it('do not come with an element that is only around the selected one', () => {
    const inHolder = parse(
      `${head}annotations:\n  - id: n\n    type: note\n    text: N\n    to: ${holder}\n`,
    );
    expect(kind.part!(inHolder, [inner])).not.toHaveProperty('annotations');
  });

  it('do not give a removed element a meaning in a comparison', () => {
    const before = parse(head);
    const after = parse(
      `${head.slice(0, head.indexOf('relations:'))}annotations:\n  - id: n\n    type: note\n    text: N\n    to: ${line}\n`,
    );
    const svg = kind.diffSvg!(before, after, {});
    expect(svg).toContain('>N</text>');
    expect(svg).not.toContain('stroke-dasharray="4 3"');
  });
});

it('a frame around a relation encloses the line as drawn, not the first one of the layout', () => {
  // The component between the two makes the drawn line go around it.
  const { model } = componentDiagramKind.parse(`kind: component-diagram
version: 1
name: Shop
elements:
  - id: a
    name: A
    position: { x: 0, y: 0 }
  - id: b
    type: interface
    name: B
    position: { x: 400, y: 0 }
  - id: m
    name: M
    position: { x: 200, y: 0 }
relations:
  - id: r
    kind: requires
    from: a
    to: b
annotations:
  - id: f
    type: frame
    around: [r]
`);
  const layout = layoutComponentDiagram(model);
  const { box } = layout.annotations!.frames.get('f')!;
  const { points } = drawComponentRelations(model, layout).relations[0]!;
  for (const point of points) {
    expect(inside(box, { ...point, width: 0, height: 0 })).toBe(true);
  }
});
