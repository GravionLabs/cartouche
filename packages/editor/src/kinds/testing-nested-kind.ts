// A small kind with elements inside others, for the specs of what such kinds share: boxes that hold
// anything, and pins that hold nothing. An element is 100 by 40 where nothing lies in it.
import { createEnvironmentInjector, EnvironmentInjector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { DiagramKind, NodeColor, Point, Rect } from '@gravionlabs/cartouche-format';
import { DOCUMENT_INIT, DocumentStore } from '../documents/document-store';
import { type NestedKind, placeElements, union } from './nested-changes';

export interface Box {
  readonly id: string;
  readonly type: 'box' | 'pin';
  readonly name: string;
  readonly parent?: string;
  readonly position?: Point;
  readonly stereotype?: string;
  readonly description?: string;
  readonly color?: NodeColor;
}

export interface Rope {
  readonly id: string;
  readonly kind: 'tie' | 'knot';
  readonly from: string;
  readonly to: string;
  readonly label?: string;
}

export interface Boxes {
  readonly name: string;
  readonly elements: readonly Box[];
  readonly relations: readonly Rope[];
}

/** An outer box that holds an inner one, which holds a pin; beside it a box and a pin, tied. */
export const BOXES: Boxes = {
  name: 'Attic',
  elements: [
    { id: 'leaf', type: 'pin', name: 'Leaf', parent: 'inner', position: { x: 40, y: 80 } },
    { id: 'inner', type: 'box', name: 'Inner', parent: 'outer' },
    { id: 'outer', type: 'box', name: 'Outer' },
    { id: 'free', type: 'box', name: 'Free', position: { x: 400, y: 0 } },
    { id: 'pin', type: 'pin', name: 'Pin', position: { x: 400, y: 200 } },
  ],
  relations: [{ id: 'rope', kind: 'tie', from: 'free', to: 'pin' }],
};

/** What lies in an element has 20 around it, and 40 above. */
export function rectsOf({ elements }: Boxes): ReadonlyMap<string, Rect> {
  const rects = new Map<string, Rect>();
  const rectOf = (element: Box): Rect => {
    const inside = elements.filter(({ parent }) => parent === element.id).map(rectOf);
    const around = inside.length > 0 ? union(inside) : undefined;
    const rect = around
      ? {
          x: around.x - 20,
          y: around.y - 40,
          width: around.width + 40,
          height: around.height + 60,
        }
      : { ...(element.position ?? { x: 0, y: 0 }), width: 100, height: 40 };
    rects.set(element.id, rect);
    return rect;
  };
  elements.forEach(rectOf);
  return rects;
}

const change = (diagram: Boxes, id: string, fields: Partial<Box>): Boxes => ({
  ...diagram,
  elements: diagram.elements.map((e) => (e.id === id ? { ...e, ...fields } : e)),
});

export const BOX_NESTING: NestedKind<Boxes, Box> = {
  elements: ({ elements }) => elements,
  withElements: (diagram, elements) => ({ ...diagram, elements }),
  rects: rectsOf,
  spacing: () => undefined,
  mayHold: (parent) => parent.type === 'box',
  setParent: (diagram, id, parent) => change(diagram, id, { parent }),
  move: (diagram, id, by) => ({
    ...diagram,
    elements: placeElements(diagram.elements, (e) => {
      const { x, y } = rectsOf(diagram).get(e.id)!;
      return e.id === id ? { x: x + by.x, y: y + by.y } : undefined;
    }),
  }),
  firstPlace: () => ({ x: 20, y: 40 }),
  nameOf: ({ name }) => name,
};

/** An empty name is not taken. */
export const renameBox = (diagram: Boxes, id: string, name: string): Boxes =>
  name.trim() ? change(diagram, id, { name: name.trim() }) : diagram;

export const changeBox = change;

/** A knot ties boxes only. */
export function changeRope(diagram: Boxes, id: string, fields: Partial<Rope>): Boxes {
  const relations = diagram.relations.map((r) => (r.id === id ? { ...r, ...fields } : r));
  const fits = relations.every(({ kind, from, to }) =>
    [from, to].every((end) =>
      fitsRope(
        kind,
        diagram.elements.find((e) => e.id === end)!,
      ),
    ),
  );
  return fits ? { ...diagram, relations } : diagram;
}

export const fitsRope = (kind: Rope['kind'], { type }: Box): boolean =>
  kind === 'tie' || type === 'box';

export function removeBoxes(diagram: Boxes, ids: readonly string[]): Boxes {
  const gone = new Set(ids);
  return {
    ...diagram,
    elements: diagram.elements.filter(({ id }) => !gone.has(id)),
    relations: diagram.relations.filter(
      ({ id, from, to }) => ![id, from, to].some((at) => gone.has(at)),
    ),
  };
}

/** The store of a document with these boxes; only its text would need more of a kind. */
export function storeOfBoxes(model: Boxes = BOXES): DocumentStore<Boxes> {
  const kind = { serialize: (boxes: Boxes) => JSON.stringify(boxes) } as DiagramKind<Boxes>;
  const injector = createEnvironmentInjector(
    [{ provide: DOCUMENT_INIT, useValue: { id: '1', kind, model, name: 'x' } }, DocumentStore],
    TestBed.inject(EnvironmentInjector),
  );
  return injector.get(DocumentStore) as DocumentStore<Boxes>;
}
