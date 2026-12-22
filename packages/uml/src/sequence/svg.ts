import type { DocumentPath, Point, Rect, SvgOptions } from '@gravionlabs/cartouche-format';
import { textSize } from '../class/size';
import { alternativeText } from '../alternative';
import { svgDocument } from '../svg/document';
import { type Marker, markerAttribute, markerDefs, OPEN_ARROW } from '../svg/markers';
import { num, roundedPath, textElement, textLines } from '../svg/markup';
import { type SvgTheme, THEMES } from '../svg/theme';
import { describeSequenceDiagram } from './describe';
import { sequenceElements } from './elements';
import { layoutSequenceDiagram, type SequenceDiagramLayout } from './layout';
import {
  type Fragment,
  isFragment,
  type Message,
  type MessageKind,
  type Note,
  type Participant,
  type ParticipantKind,
  type SequenceDiagram,
  type SequenceItem,
} from './model';

/** The height of a line of text and the padding of a box, as the layout counts them. */
const LINE = textSize('x').height;
const PADDING = 8;
const RADIUS = 6;
const CORNER = 6;
/** The folded corner of a note. */
const FOLD = 8;
/** Half the size of the cross that ends a destroyed participant. */
const CROSS = 8;

const MARKERS = {
  arrow: OPEN_ARROW,
  'arrow-filled': {
    width: 12,
    height: 12,
    refX: 11,
    refY: 6,
    path: 'M1 1 L11 6 L1 11 Z',
    fill: 'line',
  },
} as const satisfies Record<string, Marker>;

/** How each kind of message is drawn: its arrow head and whether its line is dashed. */
export const SEQUENCE_MESSAGE_STYLES: Readonly<
  Record<MessageKind, { readonly end: keyof typeof MARKERS; readonly dashed: boolean }>
> = {
  sync: { end: 'arrow-filled', dashed: false },
  async: { end: 'arrow', dashed: false },
  reply: { end: 'arrow', dashed: true },
  create: { end: 'arrow', dashed: true },
  destroy: { end: 'arrow-filled', dashed: false },
};

/** The symbol above the name, around its center, 24 high. A `participant` is only its name. */
export const PARTICIPANT_ICONS: Readonly<Record<Exclude<ParticipantKind, 'participant'>, string>> =
  {
    actor: 'M-4 -8a4 4 0 1 0 8 0a4 4 0 1 0 -8 0M0 -4V4M-8 -1H8M-7 12L0 4L7 12',
    boundary: 'M-14 -10V10M-14 0H-6M-6 0a10 10 0 1 0 20 0a10 10 0 1 0 -20 0',
    control: 'M-10 2a10 10 0 1 0 20 0a10 10 0 1 0 -20 0M5 -12L-1 -8L5 -4',
    entity: 'M-10 -1a10 10 0 1 0 20 0a10 10 0 1 0 -20 0M-10 11H10',
    database: 'M-11 -8a11 4 0 1 0 22 0a11 4 0 1 0 -22 0V8a11 4 0 0 0 22 0V-8',
  };

/**
 * The diagram as a standalone SVG, from `layoutSequenceDiagram`. The same diagram and options give
 * the same text. What names something unknown has no place and is left out.
 */
export function renderSequenceDiagramSvg(
  diagram: SequenceDiagram,
  options: SvgOptions = {},
): string {
  const theme = THEMES[options.theme ?? 'light'];
  const prefix = options.idPrefix ?? '';
  const layout = layoutSequenceDiagram(diagram);

  // From back to front.
  const frames: string[] = [];
  const messages: string[] = [];
  const heads: string[] = [];
  const crosses: string[] = [];
  const notes: string[] = [];

  for (const { elementId, path } of sequenceElements(diagram)) {
    const box = layout.elements.get(elementId);
    if (!box) continue;
    const value = valueAt(diagram, path);
    if (path[0] === 'participants') {
      heads.push(head(value as Participant, box, theme));
    } else if (path[0] === 'notes') {
      notes.push(note(value as Note, box, theme));
    } else if (isFragment(value as SequenceItem)) {
      const dividers = layout.dividers.get(elementId) ?? [];
      frames.push(frame(value as Fragment, box, dividers, theme));
    } else {
      const message = value as Message;
      const route = layout.routes.get(message.id)!;
      messages.push(arrow(message, route, box, theme, prefix));
      if (message.kind === 'destroy') crosses.push(cross(message, route, layout, theme));
    }
  }

  return svgDocument(
    {
      name: diagram.name,
      alternative: alternativeText(diagram, describeSequenceDiagram(diagram)),
      idPrefix: prefix,
    },
    layout.bounds,
    theme,
    markerDefs(MARKERS, prefix, { line: theme.muted, hollow: theme.card }),
    [
      ...lifelines(layout, theme),
      ...activations(layout, theme),
      ...frames,
      ...messages,
      ...heads,
      ...crosses,
      ...notes,
    ],
  );
}

const valueAt = (diagram: SequenceDiagram, path: DocumentPath): unknown =>
  path.reduce<unknown>((value, step) => (value as Record<string | number, unknown>)[step], diagram);

const rectElement = ({ x, y, width, height }: Rect, attributes: string): string =>
  `<rect x="${num(x)}" y="${num(y)}" width="${num(width)}" height="${num(height)}"${attributes}/>`;

const lifelines = (layout: SequenceDiagramLayout, theme: SvgTheme): string[] =>
  [...layout.lifelines.values()].map(
    ({ x, top, bottom }) =>
      `<path d="M${num(x)} ${num(top)}V${num(bottom)}" stroke="${theme.muted}" stroke-dasharray="4 4"/>`,
  );

const activations = (layout: SequenceDiagramLayout, theme: SvgTheme): string[] =>
  layout.activations.map(({ rect }) =>
    rectElement(rect, ` fill="${theme.card}" stroke="${theme.muted}"`),
  );

function head({ name, kind }: Participant, box: Rect, theme: SvgTheme): string {
  const center = box.x + box.width / 2;
  const icon =
    kind === 'participant'
      ? ''
      : `<path transform="translate(${num(center)} ${num(box.y + PADDING + 16)})" d="${PARTICIPANT_ICONS[kind]}" fill="none" stroke="${theme.primary}" stroke-width="1.5"/>`;
  const top = box.y + box.height - PADDING - textSize(name).height;
  return (
    '<g>' +
    rectElement(box, ` rx="${RADIUS}" fill="${theme.card}" stroke="${theme.border}"`) +
    icon +
    textLines(name, center, top, LINE, {
      size: 13,
      weight: 700,
      fill: theme.text,
      anchor: 'middle',
    }) +
    '</g>'
  );
}

/** The line of a message with its text: above a straight arrow, to the right of a loop. */
function arrow(
  { from, to, text = '', kind }: Message,
  route: readonly Point[],
  box: Rect,
  theme: SvgTheme,
  prefix: string,
): string {
  const { end, dashed } = SEQUENCE_MESSAGE_STYLES[kind];
  const size = textSize(text);
  const self = from === to;
  const x = self ? box.x + box.width - size.width : box.x + box.width / 2;
  const top = self ? box.y + (box.height - size.height) / 2 : box.y;
  const label = text
    ? textLines(text, x, top, LINE, {
        size: 12,
        fill: theme.text,
        anchor: self ? undefined : 'middle',
      })
    : '';
  return (
    `<g><path d="${roundedPath(route, CORNER)}" fill="none" stroke="${theme.muted}" stroke-width="1.5"` +
    `${dashed ? ' stroke-dasharray="6 4"' : ''}${markerAttribute('end', end, prefix)}/>${label}</g>`
  );
}

/** At the end of a `destroy` arrow, on the lifeline of its receiver. */
function cross(
  { to }: Message,
  route: readonly Point[],
  layout: SequenceDiagramLayout,
  theme: SvgTheme,
): string {
  const { x } = layout.lifelines.get(to)!;
  const { y } = route[route.length - 1]!;
  return (
    `<path d="M${num(x - CROSS)} ${num(y - CROSS)}L${num(x + CROSS)} ${num(y + CROSS)}` +
    `M${num(x + CROSS)} ${num(y - CROSS)}L${num(x - CROSS)} ${num(y + CROSS)}" stroke="${theme.text}" stroke-width="2"/>`
  );
}

/** A frame with its operator in a tab, the condition beside it and a line above each branch. */
function frame(
  { fragment, label, else: branches = [] }: Fragment,
  box: Rect,
  dividers: readonly number[],
  theme: SvgTheme,
): string {
  const { x, y, width } = box;
  const operator = textSize(fragment).width;
  // Where the condition starts: one character after the operator, as the layout measures it.
  const after = x + PADDING + operator + textSize(' ').width;
  const tabRight = after - 2;
  const tabHeight = LINE + PADDING / 2;
  /** A condition on the background, so that no lifeline runs through it. */
  const condition = (value: string, left: number, top: number) => {
    const text = `[${value}]`;
    return (
      rectElement({ x: left, y: top, ...textSize(text) }, ` fill="${theme.background}"`) +
      textLines(text, left, top, LINE, { size: 12, fill: theme.text })
    );
  };
  const parts = [
    rectElement(box, ` fill="none" stroke="${theme.muted}"`),
    `<path d="M${num(x)} ${num(y)}H${num(tabRight)}V${num(y + tabHeight - FOLD)}L${num(tabRight - FOLD)} ${num(y + tabHeight)}H${num(x)}Z" fill="${theme.card}" stroke="${theme.muted}"/>`,
    textElement(fragment, x + PADDING, y + tabHeight / 2, {
      size: 12,
      weight: 700,
      fill: theme.text,
    }),
  ];
  if (label) parts.push(condition(label, after, y + PADDING / 4));
  dividers.forEach((at, i) => {
    parts.push(
      `<path d="M${num(x)} ${num(at)}H${num(x + width)}" stroke="${theme.muted}" stroke-dasharray="6 4"/>`,
    );
    const branch = branches[i]?.label;
    if (branch) parts.push(condition(branch, x + PADDING, at + PADDING / 2));
  });
  return `<g>${parts.join('')}</g>`;
}

function note({ text }: Note, box: Rect, theme: SvgTheme): string {
  const { x, y, width, height } = box;
  const right = x + width;
  return (
    `<g><path d="M${num(x)} ${num(y)}H${num(right - FOLD)}L${num(right)} ${num(y + FOLD)}V${num(y + height)}H${num(x)}Z" fill="${theme.card}" stroke="${theme.border}"/>` +
    `<path d="M${num(right - FOLD)} ${num(y)}V${num(y + FOLD)}H${num(right)}" fill="none" stroke="${theme.border}"/>` +
    textLines(text, x + PADDING, y + PADDING, LINE, { size: 12, fill: theme.muted }) +
    '</g>'
  );
}
