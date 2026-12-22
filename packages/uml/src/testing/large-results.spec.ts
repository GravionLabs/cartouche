// The layout and the SVG of the large diagrams of the benchmarks stay what they were. The digests were
// recorded before the layout and the drawing were made faster (#144); a change of them is a change of what
// is drawn.

import { describe, expect, it } from 'vitest';
import { layoutClassDiagram } from '../class/layout';
import type { ClassDiagram } from '../class/model';
import { renderClassDiagramSvg } from '../class/svg';
import { largeClassDiagram } from './large';

/** 53-bit digest of a text (cyrb53): the results themselves are too large to keep. */
function digest(text: string): string {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    a = Math.imul(a ^ code, 2654435761);
    b = Math.imul(b ^ code, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(16);
}

function results(diagram: ClassDiagram) {
  const { bounds, elements, routes } = layoutClassDiagram(diagram);
  return {
    layout: digest(JSON.stringify([bounds, [...elements], [...routes]])),
    svg: digest(renderClassDiagramSvg(diagram)),
  };
}

const cases: [string, ClassDiagram][] = [
  ['50 classes', largeClassDiagram(50)],
  ['200 classes', largeClassDiagram(200)],
  ['500 classes', largeClassDiagram(500)],
  ['200 classes, left to right', { ...largeClassDiagram(200), direction: 'left-right' }],
  ['200 classes, bottom to top', { ...largeClassDiagram(200), direction: 'bottom-top' }],
  // Without packages, all classes are in one graph.
  ['200 classes without packages', { ...largeClassDiagram(200), packages: [] }],
];

describe('the large class diagrams', () => {
  it.each(cases)('of %s have the same layout and SVG as before', (name, diagram) => {
    expect(results(diagram)).toMatchSnapshot(name);
  });
});
