// A large C4 diagram for the benchmark, the same on every run.

import {
  C4_DIAGRAM_KIND,
  C4_DIAGRAM_VERSION,
  type C4Diagram,
  type C4Element,
  type C4Relation,
} from '../model';

/** What a block of ten holds beside its boundary: six containers in it, two systems and a person. */
const BLOCK: readonly Omit<C4Element, 'id' | 'name'>[] = [
  { type: 'container', technology: 'Angular' },
  { type: 'container', technology: 'ASP.NET Core' },
  { type: 'container', technology: 'PostgreSQL', shape: 'database' },
  { type: 'container', technology: 'RabbitMQ', shape: 'queue' },
  { type: 'container' },
  { type: 'container' },
  { type: 'system' },
  { type: 'system', external: true },
  { type: 'person' },
];

/** Blocks of ten elements, 1.3 relations per element, every other one with a text, no positions. */
export function largeC4Diagram(size: number): C4Diagram {
  const elements: C4Element[] = [];
  for (let block = 0; elements.length < size; block++) {
    elements.push({ id: `b${block}`, type: 'boundary', name: `Boundary ${block}` });
    BLOCK.forEach((fields, i) => {
      elements.push({
        ...fields,
        id: `e${block}-${i}`,
        name: `Element ${block}.${i}`,
        description: 'Does one part of what the whole diagram describes.',
        ...(fields.type === 'container' ? { parent: `b${block}` } : {}),
      });
    });
  }
  elements.length = size;
  // Park and Miller's generator: `Math.random` would give another diagram every time.
  let seed = 1;
  const any = (): string => {
    seed = (seed * 48271) % 2147483647;
    return elements[seed % elements.length]!.id;
  };
  const relations = Array.from({ length: Math.round(size * 1.3) }, (_, i): C4Relation => ({
    id: `r${i}`,
    from: any(),
    to: any(),
    ...(i % 2 === 0 ? { text: 'Reads and writes', technology: 'HTTPS' } : {}),
  }));
  return {
    kind: C4_DIAGRAM_KIND,
    version: C4_DIAGRAM_VERSION,
    name: 'Large',
    elements,
    relations,
  };
}
