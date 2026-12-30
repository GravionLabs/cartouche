import {
  comment,
  frame,
  stereotype,
  text,
  plantUmlAnnotations,
} from '@gravionlabs/cartouche-drawing/plantuml';
import { type Direction, nestingOf } from '@gravionlabs/cartouche-format';
import { dataFlowDiagramNameOf } from './annotations';
import { crossingsOf } from './crossings';
import type { DataFlow, DataFlowDiagram, DataFlowElement, DataFlowElementType } from './model';
import { inBoundaries } from './nesting';

/** PlantUML lays out downwards or to the right only. */
const DIRECTIONS: Record<Direction, string> = {
  'top-bottom': 'top to bottom direction',
  'bottom-top': 'top to bottom direction',
  'left-right': 'left to right direction',
  'right-left': 'left to right direction',
};

/** The keyword of a deployment diagram and the stereotype for each type. */
const ELEMENTS: Record<DataFlowElementType, readonly [keyword: string, mark: string]> = {
  external: ['rectangle', 'external entity'],
  process: ['component', 'process'],
  store: ['database', 'data store'],
  boundary: ['rectangle', 'trust boundary'],
};

/**
 * The diagram as PlantUML text between `@startuml` and `@enduml`, with the name as title, in the
 * style of a deployment diagram: a boundary is a block around what lies in it, and a flow that
 * crosses one is a thick line. Elements are named `n0`, `n1`, … in the text.
 * docs/specs/data-flow-diagram-format.md says how each is shown, what is written as a comment and
 * what is left out.
 */
export function renderDataFlowDiagramPlantUml(diagram: DataFlowDiagram): string {
  const { elements, flows, direction } = diagram;
  const lines: string[] = [];
  if (diagram.description) lines.push(comment(`description: ${diagram.description}`));
  if (direction === 'bottom-top' || direction === 'right-left') {
    lines.push(comment(`direction: ${direction}`));
  }
  if (direction) lines.push(DIRECTIONS[direction]);

  const aliases = new Map(elements.map(({ id }, i) => [id, `n${i}`]));
  const byId = new Map(elements.map((element) => [element.id, element]));
  const nesting = nestingOf(inBoundaries(elements));
  const crossings = crossingsOf(diagram);

  const block = (element: DataFlowElement, indent: string): string[] => {
    const { id, type, name, description, parent } = element;
    const alias = aliases.get(id)!;
    const own: string[] = [];
    if (parent !== undefined && !nesting.parentOf.has(id)) {
      own.push(`${indent}${comment(`parent of ${alias} not shown: ${parent}`)}`);
    }
    if (description) own.push(`${indent}${comment(`description of ${alias}: ${description}`)}`);
    const [keyword, mark] = ELEMENTS[type];
    const head = `${indent}${keyword} "${text(name)}" as ${alias} ${stereotype(mark)}`;
    const children = nesting.childrenOf.get(id) ?? [];
    if (children.length === 0) return [...own, head];
    return [
      ...own,
      `${head} {`,
      // The elements of the nesting have no `parent` that is no boundary, so these are read.
      ...children.flatMap((child) => block(byId.get(child.id)!, `${indent}  `)),
      `${indent}}`,
    ];
  };
  lines.push(...nesting.roots.flatMap(({ id }) => block(byId.get(id)!, '')));

  // After all elements, so that none is made anew within a block by a flow that names it.
  for (const flow of flows) {
    const from = aliases.get(flow.from);
    const to = aliases.get(flow.to);
    if (from === undefined || to === undefined) {
      const said = flow.text?.trim();
      const how = flow.protocol?.trim();
      lines.push(
        comment(
          `flow from ${flow.from} to ${flow.to}` +
            `${said ? ` with ${said}` : ''}${how ? ` [${how}]` : ''}: unknown element`,
        ),
      );
      continue;
    }
    const arrow = crossings.has(flow.id) ? '-[thickness=3]->' : '-->';
    const label = labelOf(flow);
    lines.push(`${from} ${arrow} ${to}${label && ` : ${label}`}`);
  }
  lines.push(...plantUmlAnnotations(diagram.annotations, dataFlowDiagramNameOf(diagram)));
  return frame(diagram.name, lines);
}

/**
 * The text and, on a line of its own, the protocol in brackets; `\n` breaks a line in PlantUML.
 * PlantUML drops brackets around a whole label, so without a text they are written as codes.
 */
function labelOf({ text: what, protocol }: DataFlow): string {
  const said = what?.trim() ? text(what) : '';
  const how = protocol?.trim();
  if (!how) return said;
  return said ? `${said}\\n[${text(how)}]` : `<U+005B>${text(how)}<U+005D>`;
}
