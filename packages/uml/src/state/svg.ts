import {
  accentColor,
  alternativeText,
  annotationSentence,
  drawAnnotations,
  bar,
  type Comparison,
  diamond,
  dot,
  type Drawn,
  FADED,
  legend,
  lineLabel,
  markerAttribute,
  markerDefs,
  MARK_COLORS,
  MARKS,
  num,
  OPEN_ARROW,
  type Paint,
  REMOVED_DASH,
  roundedPath,
  svgDocument,
  textElement,
  textLines,
  type SvgTheme,
  THEMES,
  viewOf,
  lineBadges,
  marked,
  textColor,
} from '@gravionlabs/cartouche-drawing';
import {
  type Point,
  type Rect,
  type SvgOptions,
  ancestorsOf,
  nestingOf,
} from '@gravionlabs/cartouche-format';
import { describeStateDiagram } from './describe';
import { layoutStateDiagram } from './layout';
import type { State, StateDiagram, Transition } from './model';
import { pseudostateOf } from './pseudostates';
import { activityTexts, STATE_CARD, stateSize } from './size';
import { CORNER, drawStateTransitions, type TransitionText } from './transitions';

const RADIUS = 12;
const NAMESPACE = 'state';
/** How far the border of a mark stands off the shape of a pseudostate. */
const MARK_GAP = 3;

/**
 * The diagram as a standalone SVG, from `layoutStateDiagram`. The same diagram and options give the
 * same text. A transition from or to a state that does not exist is left out.
 */
export function renderStateDiagramSvg(diagram: StateDiagram, options: SvgOptions = {}): string {
  return drawStateDiagram(diagram, options);
}

/**
 * {@link renderStateDiagramSvg}, with a `comparison` for a diagram that holds two states: what it
 * marks stands out, the rest is muted, and a legend says what the marks mean.
 */
export function drawStateDiagram(
  diagram: StateDiagram,
  options: SvgOptions,
  comparison?: Comparison<StateDiagram>,
): string {
  const theme = THEMES[options.theme ?? 'light'];
  const prefix = options.idPrefix ?? '';
  const layout = layoutStateDiagram(diagram);
  const rect = (id: string) => layout.elements.get(id)!;
  const nesting = nestingOf(diagram.states);
  const { transitions, texts } = drawStateTransitions(diagram, layout);

  const paint: Paint | undefined = comparison && {
    marks: comparison.marks,
    colors: MARK_COLORS[options.theme ?? 'light'],
  };
  const drawnTransitions = new Map(
    transitions.map(({ transition }) => [transition.id, transition]),
  );

  // The outer states first, so that what lies in them is on top.
  const holders = diagram.states
    .filter(({ id }) => nesting.childrenOf.has(id))
    .map((state) => ({ state, depth: ancestorsOf(nesting, state.id).length }))
    .sort((a, b) => a.depth - b.depth)
    .map(({ state }) => state);
  const { annotations } = layout;
  const { behind = [], front = [] } = annotations
    ? drawAnnotations(diagram.annotations ?? [], annotations, theme, paint)
    : {};

  const drawn: Drawn[] = [
    ...behind,
    ...holders.map((state) => holderBox(state, rect(state.id), theme, paint)),
    ...transitions.map(({ transition, points }) =>
      transitionLine(transition, points, theme, prefix, paint),
    ),
    ...diagram.states
      .filter(({ id }) => !nesting.childrenOf.has(id))
      .map((state) => stateShape(state, rect(state.id), theme, paint)),
    ...texts.map((text) => label(text, theme, drawnTransitions.get(text.transitionId)!, paint)),
    ...(paint
      ? lineBadges(
          transitions.map(({ transition, points }) => ({
            link: transition,
            points,
            label: texts.find(({ transitionId }) => transitionId === transition.id)?.box,
          })),
          theme,
          paint,
        )
      : []),
    ...front,
  ];
  let view = viewOf(drawn.map(({ box }) => box));
  if (paint) {
    const key = legend(view, theme, paint.colors);
    drawn.push(key);
    view = viewOf([view, key.box]);
  }

  const alternative = alternativeText(diagram, describeStateDiagram(comparison?.now ?? diagram));
  const defs = (idPrefix: string, line: string) =>
    markerDefs({ arrow: OPEN_ARROW }, idPrefix, { line, hollow: theme.card }, NAMESPACE);
  return svgDocument(
    {
      name: diagram.name,
      alternative: [
        comparison?.summary,
        alternative,
        annotations && annotationSentence(diagram.annotations ?? [], annotations, paint),
      ]
        .filter(Boolean)
        .join(' '),
      idPrefix: prefix,
      background: options.background,
    },
    view,
    theme,
    [
      defs(prefix, theme.muted),
      ...(paint ? MARKS.map((mark) => defs(`${prefix}${mark}-`, paint.colors[mark])) : []),
    ].join('\n'),
    drawn.map(({ svg }) => svg),
  );
}

/** The color of a state; what a comparison does not mark has none. */
const colorOf = (state: State, paint?: Paint): State['color'] =>
  paint && !paint.marks.get(state) ? undefined : state.color;

const stroke = (state: State, theme: SvgTheme, paint?: Paint): string => {
  const color = colorOf(state, paint);
  return color ? accentColor(color, theme) : theme.border;
};

const outline = ({ x, y, width, height }: Rect, attributes: string): string =>
  `<rect x="${num(x)}" y="${num(y)}" width="${num(width)}" height="${num(height)}" rx="${RADIUS}" ${attributes}/>`;

/**
 * The name, and below a line the activities. The name is in the middle of a card; in a heading it
 * is at the left, out of the way of the lines that enter from above.
 */
function content(
  state: State,
  { x, y, width }: Rect,
  theme: SvgTheme,
  paint?: Paint,
  holds = false,
): string[] {
  const { line, paddingX, paddingY } = STATE_CARD;
  const name = (state.name ?? '').split('\n');
  const parts = name.map((row, index) =>
    textElement(row, holds ? x + paddingX : x + width / 2, y + paddingY + (index + 0.5) * line, {
      size: 13,
      weight: 700,
      ...(holds ? {} : { anchor: 'middle' as const }),
      fill: textColor(theme, state, paint),
    }),
  );
  const activities = activityTexts(state).flatMap((text) => text.split('\n'));
  if (activities.length > 0) {
    const top = y + 2 * paddingY + name.length * line;
    parts.push(
      `<path d="M${num(x)} ${num(top)}H${num(x + width)}" stroke="${stroke(state, theme, paint)}"/>`,
      textLines(activities.join('\n'), x + paddingX, top + paddingY, line, {
        size: 12,
        fill: textColor(theme, state, paint),
      }),
    );
  }
  return parts;
}

/** A state with others inside: a frame with its name in the heading. */
function holderBox(state: State, box: Rect, theme: SvgTheme, paint?: Paint): Drawn {
  const heading = box.y + stateSize(state, true).height;
  const color = stroke(state, theme, paint);
  const mark = paint?.marks.get(state);
  const sign = mark && marked(mark, box, RADIUS, theme, paint!);
  const parts = [
    outline(box, `fill="${theme.muted}" fill-opacity="0.06" stroke="${color}" stroke-width="1.5"`),
    ...content(state, box, theme, paint, true),
    `<path d="M${num(box.x)} ${num(heading)}H${num(box.x + box.width)}" stroke="${color}"/>`,
    sign?.svg ?? '',
  ];
  return { svg: `<g>${parts.join('')}</g>`, box: sign?.box ?? box };
}

/**
 * A card, or the shape of a pseudostate: a dot, filled for the initial one and in a ring for a final
 * one, the diamond of a choice, the bar of a fork or join, or the circle with an H of a history.
 */
function stateShape(state: State, box: Rect, theme: SvgTheme, paint?: Paint): Drawn {
  const mark = paint?.marks.get(state);
  const pseudostate = pseudostateOf(state);
  const card = !pseudostate;
  const gap = card ? 0 : MARK_GAP;
  const around = {
    x: box.x - gap,
    y: box.y - gap,
    width: box.width + 2 * gap,
    height: box.height + 2 * gap,
  };
  const sign = mark && marked(mark, around, card ? RADIUS : MARK_GAP, theme, paint!);
  const color = colorOf(state, paint);
  const outlined = `fill="${theme.card}" stroke="${stroke(state, theme, paint)}" stroke-width="1.5"`;
  /** Of a dot and a bar. */
  const filled = color ? accentColor(color, theme) : textColor(theme, state, paint);
  const shape = !pseudostate
    ? outline(box, outlined) + content(state, box, theme, paint).join('')
    : pseudostate.shape === 'diamond'
      ? `<path d="${diamond(box)}" ${outlined}/>`
      : pseudostate.shape === 'history'
        ? history(box, outlined, textColor(theme, state, paint))
        : pseudostate.shape === 'bar'
          ? bar(box, filled)
          : dot(box, filled, theme, pseudostate.shape === 'ring');
  return { svg: `<g>${shape}${sign?.svg ?? ''}</g>`, box: sign?.box ?? box };
}

function history({ x, y, width, height }: Rect, outlined: string, fill: string): string {
  const cx = x + width / 2;
  const cy = y + height / 2;
  const circle = `<circle cx="${num(cx)}" cy="${num(cy)}" r="${num(width / 2)}" ${outlined}/>`;
  return circle + textElement('H', cx, cy, { size: 13, weight: 700, anchor: 'middle', fill });
}

function transitionLine(
  transition: Transition,
  points: readonly Point[],
  theme: SvgTheme,
  prefix: string,
  paint?: Paint,
): Drawn {
  const mark = paint?.marks.get(transition);
  const line = mark
    ? `stroke="${paint!.colors[mark]}" stroke-width="2"`
    : `stroke="${theme.muted}" stroke-width="1.5"${paint ? ` opacity="${FADED}"` : ''}`;
  const dash = mark === 'removed' ? ` stroke-dasharray="${REMOVED_DASH}"` : '';
  const markers = mark ? `${prefix}${mark}-` : prefix;
  const xs = points.map(({ x }) => x);
  const ys = points.map(({ y }) => y);
  return {
    svg: `<path d="${roundedPath(points, CORNER)}" fill="none" ${line}${dash}${markerAttribute('end', 'arrow', markers, NAMESPACE)}/>`,
    box: {
      x: Math.min(...xs),
      y: Math.min(...ys),
      width: Math.max(...xs) - Math.min(...xs),
      height: Math.max(...ys) - Math.min(...ys),
    },
  };
}

function label(
  { text, x, box }: TransitionText,
  theme: SvgTheme,
  transition: Transition,
  paint?: Paint,
): Drawn {
  const color = textColor(theme, transition, paint);
  return { svg: lineLabel(text, x, box, STATE_CARD.line, theme, color), box };
}
