import { describe, expect, it } from 'vitest';
import { classDiagramKind } from './kind';
import { layoutClassDiagram } from './layout';
import type { ClassDiagram } from './model';
import { parseClassDiagram } from './parse';
import { classDiagramPart } from './part';

const diagram = parseClassDiagram(`kind: class-diagram
version: 1
name: Shop
description: The whole shop.
packages:
  - id: domain
    name: Domain
  - id: infra
    name: Infrastructure
classes:
  - id: order
    name: Order
    package: domain
  - id: line
    name: OrderLine
    package: domain
  - id: customer
    name: Customer
    package: domain
  - id: store
    name: Store
    package: infra
  - id: clock
    name: Clock
relations:
  - id: has
    kind: composition
    from: order
    to: line
  - id: by
    kind: association
    from: order
    to: customer
  - id: reads
    kind: dependency
    from: store
    to: order
`);

const ids = (elements: readonly { readonly id: string }[]) => elements.map(({ id }) => id);

describe('the part of a class diagram', () => {
  it('keeps the selected classes, their packages and the relations between them', () => {
    const part = classDiagramPart(diagram, ['order', 'line', 'clock', 'reads'])!;

    expect(ids(part.classes)).toEqual(['order', 'line', 'clock']);
    expect(ids(part.packages)).toEqual(['domain']);
    expect(ids(part.relations)).toEqual(['has']);
    expect(part.classes[0]!.package).toBe('domain');
  });

  it('draws them at the places and in the sizes they have in the diagram', () => {
    const before = layoutClassDiagram(diagram).elements;
    const after = layoutClassDiagram(classDiagramPart(diagram, ['order', 'clock'])!).elements;

    for (const id of ['order', 'clock', 'domain']) expect(after.get(id)).toEqual(before.get(id));
  });

  it('takes a selected package with its classes', () => {
    const part = classDiagramPart(diagram, ['infra'])!;

    expect(ids(part.classes)).toEqual(['store']);
    expect(ids(part.packages)).toEqual(['infra']);
    expect(part.relations).toEqual([]);
  });

  it('takes the notes that lead into it where they are drawn, and the frames around it', () => {
    const annotated: ClassDiagram = {
      ...diagram,
      annotations: [
        { id: 'in', type: 'note', text: 'In', to: 'order' },
        { id: 'out', type: 'note', text: 'Out', to: 'store' },
        { id: 'loose', type: 'note', text: 'Loose' },
        { id: 'both', type: 'frame', around: ['order', 'store'] },
        { id: 'one', type: 'frame', around: ['order'] },
      ],
    };
    const { x, y } = layoutClassDiagram(annotated).elements.get('in')!;

    expect(classDiagramPart(annotated, ['order'])!.annotations).toEqual([
      { id: 'in', type: 'note', text: 'In', to: 'order', position: { x, y } },
      { id: 'one', type: 'frame', around: ['order'] },
    ]);
    // Selected, it has its elements with it.
    const framed = classDiagramPart(annotated, ['both', 'loose'])!;
    expect(ids(framed.classes)).toEqual(
      ids(classDiagramPart(diagram, ['order', 'store'])!.classes),
    );
    expect(ids(framed.annotations!)).toEqual(['in', 'out', 'loose', 'both', 'one']);
    expect(ids(classDiagramPart(annotated, ['loose'])!.annotations!)).toEqual(['loose']);
    expect(classDiagramPart(annotated, ['clock'])).not.toHaveProperty('annotations');
  });

  it('is nothing without a selected class or package', () => {
    expect(classDiagramPart(diagram, [])).toBeUndefined();
    expect(classDiagramPart(diagram, ['has', 'gone'])).toBeUndefined();
  });

  it('is drawn with a text alternative of its own, and leaves the diagram as it was', () => {
    const text = classDiagramKind.serialize(diagram);

    const svg = classDiagramKind.svg(classDiagramKind.part!(diagram, ['clock'])!, {});

    expect(svg).toContain('1 class');
    expect(svg).not.toContain('The whole shop.');
    expect(svg).not.toContain('Order');
    expect(classDiagramKind.serialize(diagram)).toBe(text);
  });
});
