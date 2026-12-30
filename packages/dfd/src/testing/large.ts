// A large data flow diagram for the benchmark, the same on every run.

import {
  DATA_FLOW_DIAGRAM_KIND,
  DATA_FLOW_DIAGRAM_VERSION,
  type DataFlow,
  type DataFlowDiagram,
  type DataFlowElement,
} from '../model';

/** What a block of ten holds beside its two boundaries, and which of them each lies in. */
const BLOCK: readonly (Pick<DataFlowElement, 'type'> & { readonly inside?: 'outer' | 'inner' })[] =
  [
    { type: 'process', inside: 'outer' },
    { type: 'process', inside: 'outer' },
    { type: 'store', inside: 'outer' },
    { type: 'process', inside: 'inner' },
    { type: 'process', inside: 'inner' },
    { type: 'store', inside: 'inner' },
    { type: 'external' },
    { type: 'process' },
  ];

/** Blocks of ten elements, 1.3 flows per element, every other one with a text, no positions. */
export function largeDataFlowDiagram(size: number): DataFlowDiagram {
  const elements: DataFlowElement[] = [];
  for (let block = 0; elements.length < size; block++) {
    const outer = `outer${block}`;
    elements.push(
      { id: outer, type: 'boundary', name: `Zone ${block}` },
      { id: `inner${block}`, type: 'boundary', name: `Inner zone ${block}`, parent: outer },
      ...BLOCK.map(({ type, inside }, i): DataFlowElement => ({
        id: `e${block}-${i}`,
        type,
        name: `Element ${block}.${i}`,
        description: 'Does one part of what the whole diagram describes.',
        ...(inside ? { parent: `${inside}${block}` } : {}),
      })),
    );
  }
  elements.length = size;
  const ends = elements.filter(({ type }) => type !== 'boundary');
  // Park and Miller's generator: `Math.random` would give another diagram every time.
  let seed = 1;
  const any = (): string => {
    seed = (seed * 48271) % 2147483647;
    return ends[seed % ends.length]!.id;
  };
  const flows = Array.from({ length: Math.round(size * 1.3) }, (_, i): DataFlow => ({
    id: `f${i}`,
    from: any(),
    to: any(),
    ...(i % 2 === 0 ? { text: 'address, cart', protocol: 'HTTPS' } : {}),
  }));
  return {
    kind: DATA_FLOW_DIAGRAM_KIND,
    version: DATA_FLOW_DIAGRAM_VERSION,
    name: 'Large',
    elements,
    flows,
  };
}
