// Not part of Ariadne and not shipped: registers the copied saga core as a `DiagramKind`, so that a test can
// show that the contract carries sagas (#19).
import {
  DiagramFormatError as SagaFormatError,
  DiagramVersionError as SagaVersionError,
  type Diagram,
  emptyDiagram,
  layoutDiagram,
  locateSourceError,
  nodeSize,
  parseDiagramWithNotes,
  serializeDiagram,
  validate,
} from '@ariadne/core';
import { diagramToMermaid, renderDiagramSvg } from '@ariadne/export';
import {
  DiagramFormatError,
  type DiagramKind,
  DiagramVersionError,
  type Rect,
  readYaml,
} from '@gravionlabs/cartouche-format';

export interface SagaModel {
  readonly diagram: Diagram;
  /** Whether the file has the field `kind`: it is written back only then (ADR 0002, rule 6). */
  readonly writesKind: boolean;
}

function parse(text: string) {
  try {
    const { diagram, notes } = parseDiagramWithNotes(text);
    const writesKind = Object.hasOwn(readYaml(text) as object, 'kind');
    return { model: { diagram, writesKind }, notes };
  } catch (e) {
    if (e instanceof SagaVersionError) throw new DiagramVersionError(e.message, e.version);
    if (!(e instanceof SagaFormatError)) throw e;
    // Ariadne names the place in its message and finds it in the text from that.
    const range = locateSourceError(text, e.message) ?? undefined;
    throw new DiagramFormatError(e.message, [], range);
  }
}

/** The smallest rectangle around the rectangles; a point is a rectangle without extent. */
function around(rects: readonly { x: number; y: number; width?: number; height?: number }[]): Rect {
  const x = Math.min(...rects.map((r) => r.x));
  const y = Math.min(...rects.map((r) => r.y));
  const width = Math.max(...rects.map((r) => r.x + (r.width ?? 0))) - x;
  const height = Math.max(...rects.map((r) => r.y + (r.height ?? 0))) - y;
  return { x, y, width, height };
}

function layout({ diagram }: SagaModel) {
  const { positions, labels, routes } = layoutDiagram(diagram);
  const elements = new Map<string, Rect>();
  for (const node of diagram.nodes) {
    elements.set(node.id, { ...positions.get(node.id)!, ...nodeSize(node) });
  }
  for (const { edgeId, position, size } of labels) elements.set(edgeId, { ...position, ...size });
  // Compensations and loops have no label box in this layout: they take the room of their route.
  for (const { id } of diagram.edges) {
    if (!elements.has(id)) elements.set(id, around(routes.get(id)!));
  }
  return { bounds: around([...elements.values()]), elements };
}

export const sagaKind: DiagramKind<SagaModel> = {
  id: 'saga',
  label: 'Saga',
  filePatterns: ['*.saga.yaml'],
  // Files older than Cartouche have a version and no kind (ADR 0002, rule 5).
  claims: (document) => Object.hasOwn(document as object, 'version'),
  create: (name) => ({ diagram: { ...emptyDiagram(), name }, writesKind: true }),
  parse,
  serialize: ({ diagram, writesKind }) =>
    `${writesKind ? 'kind: saga\n' : ''}${serializeDiagram(diagram)}`,
  validate: ({ diagram }) => validate(diagram),
  layout,
  pathOf({ diagram }, elementId) {
    for (const list of ['nodes', 'edges'] as const) {
      const index = diagram[list].findIndex(({ id }) => id === elementId);
      if (index >= 0) return [list, index];
    }
    return undefined;
  },
  elementAt({ diagram }, [list, index]) {
    if ((list !== 'nodes' && list !== 'edges') || typeof index !== 'number') return undefined;
    return diagram[list][index]?.id;
  },
  // Ariadne has no dark drawing; the theme is a wish that a kind may not be able to grant.
  svg: ({ diagram }, { idPrefix }) => renderDiagramSvg(diagram, { idPrefix }).svg,
  exporters: [
    {
      id: 'mermaid',
      label: 'Mermaid',
      export: ({ diagram }, { baseName }) => [
        { name: `${baseName}.mmd`, mediaType: 'text/plain', content: diagramToMermaid(diagram) },
      ],
    },
  ],
};
