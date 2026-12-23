import {
  accentColor,
  alternativeText,
  markerAttribute,
  markerDefs,
  num,
  OPEN_ARROW,
  roundedPath,
  svgDocument,
  textElement,
  textLines,
  type SvgTheme,
  THEMES,
  viewOf,
} from '@gravionlabs/cartouche-drawing';
import type { Point, Rect, SvgOptions } from '@gravionlabs/cartouche-format';
import { describeStateDiagram } from './describe';
import { layoutStateDiagram } from './layout';
import type { State, StateDiagram } from './model';
import { ancestorsOf, nestingOf } from '../nested/nesting';
import { activityTexts, STATE_CARD, stateSize } from './size';
import { CORNER, drawStateTransitions, type TransitionText } from './transitions';

const RADIUS = 12;
const NAMESPACE = 'state';

interface Drawn {
  readonly svg: string;
  readonly box: Rect;
}

/**
 * The diagram as a standalone SVG, from `layoutStateDiagram`. The same diagram and options give the
 * same text. A transition from or to a state that does not exist is left out.
 */
export function renderStateDiagramSvg(diagram: StateDiagram, options: SvgOptions = {}): string {
  const theme = THEMES[options.theme ?? 'light'];
  const prefix = options.idPrefix ?? '';
  const layout = layoutStateDiagram(diagram);
  const rect = (id: string) => layout.elements.get(id)!;
  const nesting = nestingOf(diagram.states);
  const { transitions, texts } = drawStateTransitions(diagram, layout);

  // The outer states first, so that what lies in them is on top.
  const holders = diagram.states
    .filter(({ id }) => nesting.childrenOf.has(id))
    .map((state) => ({ state, depth: ancestorsOf(nesting, state.id).length }))
    .sort((a, b) => a.depth - b.depth)
    .map(({ state }) => state);
  const drawn: Drawn[] = [
    ...holders.map((state) => holderBox(state, rect(state.id), theme)),
    ...transitions.map(({ points }) => transitionLine(points, theme, prefix)),
    ...diagram.states
      .filter(({ id }) => !nesting.childrenOf.has(id))
      .map((state) => stateShape(state, rect(state.id), theme)),
    ...texts.map((text) => label(text, theme)),
  ];

  return svgDocument(
    {
      name: diagram.name,
      alternative: alternativeText(diagram, describeStateDiagram(diagram)),
      idPrefix: prefix,
    },
    viewOf(drawn.map(({ box }) => box)),
    theme,
    markerDefs({ arrow: OPEN_ARROW }, prefix, { line: theme.muted, hollow: theme.card }, NAMESPACE),
    drawn.map(({ svg }) => svg),
  );
}

const stroke = ({ color }: State, theme: SvgTheme): string =>
  color ? accentColor(color, theme) : theme.border;

const outline = ({ x, y, width, height }: Rect, attributes: string): string =>
  `<rect x="${num(x)}" y="${num(y)}" width="${num(width)}" height="${num(height)}" rx="${RADIUS}" ${attributes}/>`;

/**
 * The name, and below a line the activities. The name is in the middle of a card; in a heading it
 * is at the left, out of the way of the lines that enter from above.
 */
function content(state: State, { x, y, width }: Rect, theme: SvgTheme, holds = false): string[] {
  const { line, paddingX, paddingY } = STATE_CARD;
  const name = (state.name ?? '').split('\n');
  const parts = name.map((row, index) =>
    textElement(row, holds ? x + paddingX : x + width / 2, y + paddingY + (index + 0.5) * line, {
      size: 13,
      weight: 700,
      ...(holds ? {} : { anchor: 'middle' as const }),
      fill: theme.text,
    }),
  );
  const activities = activityTexts(state).flatMap((text) => text.split('\n'));
  if (activities.length > 0) {
    const top = y + 2 * paddingY + name.length * line;
    parts.push(
      `<path d="M${num(x)} ${num(top)}H${num(x + width)}" stroke="${stroke(state, theme)}"/>`,
      textLines(activities.join('\n'), x + paddingX, top + paddingY, line, {
        size: 12,
        fill: theme.text,
      }),
    );
  }
  return parts;
}

/** A state with others inside: a frame with its name in the heading. */
function holderBox(state: State, box: Rect, theme: SvgTheme): Drawn {
  const heading = box.y + stateSize(state, true).height;
  const parts = [
    outline(
      box,
      `fill="${theme.muted}" fill-opacity="0.06" stroke="${stroke(state, theme)}" stroke-width="1.5"`,
    ),
    ...content(state, box, theme, true),
    `<path d="M${num(box.x)} ${num(heading)}H${num(box.x + box.width)}" stroke="${stroke(state, theme)}"/>`,
  ];
  return { svg: `<g>${parts.join('')}</g>`, box };
}

/** A card, or the dot of a pseudostate: filled for the initial one, in a ring for a final one. */
function stateShape(state: State, box: Rect, theme: SvgTheme): Drawn {
  if (state.type === 'state') {
    const card = outline(
      box,
      `fill="${theme.card}" stroke="${stroke(state, theme)}" stroke-width="1.5"`,
    );
    return { svg: `<g>${card}${content(state, box, theme).join('')}</g>`, box };
  }
  const cx = num(box.x + box.width / 2);
  const cy = num(box.y + box.height / 2);
  const radius = box.width / 2;
  const fill = state.color ? accentColor(state.color, theme) : theme.text;
  const circle = (r: number, attributes: string) =>
    `<circle cx="${cx}" cy="${cy}" r="${num(r)}" ${attributes}/>`;
  const svg =
    state.type === 'initial'
      ? circle(radius, `fill="${fill}"`)
      : circle(radius - 1, `fill="${theme.card}" stroke="${fill}" stroke-width="2"`) +
        circle(radius - 6, `fill="${fill}"`);
  return { svg: `<g>${svg}</g>`, box };
}

function transitionLine(points: readonly Point[], theme: SvgTheme, prefix: string): Drawn {
  const xs = points.map(({ x }) => x);
  const ys = points.map(({ y }) => y);
  return {
    svg: `<path d="${roundedPath(points, CORNER)}" fill="none" stroke="${theme.muted}" stroke-width="1.5"${markerAttribute('end', 'arrow', prefix, NAMESPACE)}/>`,
    box: {
      x: Math.min(...xs),
      y: Math.min(...ys),
      width: Math.max(...xs) - Math.min(...xs),
      height: Math.max(...ys) - Math.min(...ys),
    },
  };
}

function label({ text, x, box }: TransitionText, theme: SvgTheme): Drawn {
  const rows = textLines(text, x, box.y, STATE_CARD.line, {
    size: 12,
    fill: theme.text,
    anchor: 'middle',
  });
  return {
    svg: `<g><rect x="${num(box.x)}" y="${num(box.y)}" width="${num(box.width)}" height="${num(box.height)}" rx="4" fill="${theme.background}"/>${rows}</g>`,
    box,
  };
}
