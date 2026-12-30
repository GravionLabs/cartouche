// Where the notes and frames of a sequence diagram go: what the shared layout has to know of the drawing.

import { layoutAnnotations, textSize } from '@gravionlabs/cartouche-drawing';
import {
  type Annotation,
  type DiagramLayout,
  type Point,
  type Rect,
  unionRects,
} from '@gravionlabs/cartouche-format';
import { sequenceDiagramAnnotations } from './annotations';
import { elementValue, sequenceElements } from './elements';
import {
  type Fragment,
  isFragment,
  isMessage,
  type ParticipantGroup,
  type SequenceDiagram,
  type SequenceItem,
} from './model';

/** Between a border and a text, and half the size of the cross of a `destroy`, as they are drawn. */
const PADDING = 8;

/** What is needed of the layout of a sequence diagram. */
interface SequencePlaces extends DiagramLayout {
  readonly lifelines: ReadonlyMap<
    string,
    { readonly x: number; readonly top: number; readonly bottom: number }
  >;
  readonly routes: ReadonlyMap<string, readonly Point[]>;
  readonly activations: readonly { readonly rect: Rect }[];
  readonly dividers: ReadonlyMap<string, readonly number[]>;
}

/** The layout with the places of the notes and frames, which leave everything else where it is. */
export function withSequenceAnnotations<L extends SequencePlaces>(
  layout: L,
  diagram: SequenceDiagram,
  annotated: readonly Annotation[],
): L {
  const taken: Rect[] = layout.activations.map(({ rect }) => rect);
  const otherLines: (readonly Point[])[] = [...layout.lifelines.values()].map(
    ({ x, top, bottom }) => [
      { x, y: top },
      { x, y: bottom },
    ],
  );
  for (const { elementId, path } of sequenceElements(diagram)) {
    const box = layout.elements.get(elementId);
    if (!box) continue;
    const value = elementValue(diagram, path);
    if (path[0] === 'groups') {
      // Its box holds the participants and messages; only its name must stay readable.
      const { height } = textSize((value as ParticipantGroup).name);
      taken.push({ ...box, height: height + PADDING });
      continue;
    }
    if (path[0] === 'messages') {
      const item = value as SequenceItem;
      if (isFragment(item)) {
        const dividers = layout.dividers.get(elementId) ?? [];
        taken.push(...fragmentLabels(item, box, dividers));
        otherLines.push(...fragmentBorders(box, dividers));
        continue;
      }
      if (isMessage(item) && item.kind === 'destroy') {
        const { x, y } = layout.routes.get(elementId)!.at(-1)!;
        const size = 2 * PADDING;
        taken.push({ x: x - PADDING, y: y - PADDING, width: size, height: size });
      }
    }
    taken.push(box);
  }

  // A fragment or own note has a place, but no id that a note or frame may name.
  const targets = new Set(sequenceDiagramAnnotations.targets(diagram));
  const annotations = layoutAnnotations(annotated, {
    boxes: new Map([...layout.elements].filter(([id]) => targets.has(id))),
    lines: layout.routes,
    otherLines,
    taken,
  });
  const elements = new Map(layout.elements);
  for (const [id, { box }] of annotations.frames) elements.set(id, box);
  for (const [id, box] of annotations.notes) elements.set(id, box);
  const bounds = unionRects([
    ...(layout.elements.size > 0 ? [layout.bounds] : []),
    ...elements.values(),
  ]);
  return { ...layout, bounds, elements, annotations };
}

/** The tab with the condition beside it, and the condition of each further branch. */
function fragmentLabels(
  { fragment, label, else: branches = [] }: Fragment,
  { x, y }: Rect,
  dividers: readonly number[],
): Rect[] {
  const operator = textSize(`${fragment} `);
  const condition = textSize(label ? `[${label}]` : '');
  return [
    {
      x,
      y,
      width: operator.width + condition.width + 2 * PADDING,
      height: condition.height + PADDING,
    },
    ...dividers.flatMap((at, i) => {
      const text = branches[i]?.label;
      if (!text) return [];
      const { width, height } = textSize(`[${text}]`);
      return [{ x, y: at, width: width + 2 * PADDING, height: height + PADDING }];
    }),
  ];
}

/** The frame of a fragment and the lines above its further branches. */
function fragmentBorders({ x, y, width, height }: Rect, dividers: readonly number[]): Point[][] {
  const [right, bottom] = [x + width, y + height];
  return [
    [
      { x, y },
      { x: right, y },
      { x: right, y: bottom },
      { x, y: bottom },
      { x, y },
    ],
    ...dividers.map((at) => [
      { x, y: at },
      { x: right, y: at },
    ]),
  ];
}
