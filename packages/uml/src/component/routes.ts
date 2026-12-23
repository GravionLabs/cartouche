// Where the first lines of relations run, and what of an interface they meet and go around.

import type { Point, Rect } from '@gravionlabs/cartouche-format';
import { nestedRoutes } from '../nested/layout';
import type { Nesting } from '../nested/nesting';
import type { ComponentDiagram, ComponentElement } from './model';
import { COMPONENT_CARD, interfaceCircle, interfaceName } from './size';

/** Whether an element is drawn as a circle: an interface without others inside. */
export const isCircle = (element: ComponentElement, nesting: Nesting): boolean =>
  element.type === 'interface' && !nesting.childrenOf.has(element.id);

/** The square around the circle of an interface. */
export function circleBox(rect: Rect): Rect {
  const { x, y } = interfaceCircle(rect);
  const { radius } = COMPONENT_CARD;
  return { x: x - radius, y: y - radius, width: 2 * radius, height: 2 * radius };
}

/**
 * Where a line meets an interface: at the height of its circle, or of the half circle of `radius`
 * around it, and as wide as its name, so that a line turns beside the name and never runs into it.
 */
export function attachBox(rect: Rect, radius: number): Rect {
  return { x: rect.x, y: interfaceCircle(rect).y - radius, width: rect.width, height: 2 * radius };
}

/** The first line of each relation, as of `nestedRoutes`, to the attach boxes of interfaces. */
export function componentRoutes(
  { elements, relations }: ComponentDiagram,
  rects: ReadonlyMap<string, Rect>,
  nesting: Nesting,
): Map<string, readonly Point[]> {
  const routing = new Map(rects);
  const names: Rect[] = [];
  for (const element of elements) {
    if (!isCircle(element, nesting)) continue;
    const rect = rects.get(element.id)!;
    routing.set(element.id, attachBox(rect, COMPONENT_CARD.radius));
    names.push(interfaceName(rect));
  }
  return nestedRoutes(relations, routing, nesting, names);
}
