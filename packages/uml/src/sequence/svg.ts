import {
  accentColor,
  ACTOR_FIGURE,
  textSize,
  alternativeText,
  annotationSentence,
  drawAnnotations,
  svgDocument,
  type Marker,
  markerAttribute,
  markerDefs,
  OPEN_ARROW,
  num,
  roundedPath,
  textElement,
  textLines,
  type SvgTheme,
  THEMES,
  viewOf,
  BADGE,
  badge,
  type Comparison,
  FADED,
  legend,
  type Mark,
  MARK_COLORS,
  MARKS,
  middle,
  outline,
  type Paint,
  REMOVED_DASH,
} from '@gravionlabs/cartouche-drawing';
import type { Point, Rect, SvgOptions } from '@gravionlabs/cartouche-format';
import { describeSequencePicture } from './describe';
import { elementValue, sequenceElements } from './elements';
import { layoutSequenceDiagram, REF_TAB, type SequenceDiagramLayout } from './layout';
import {
  type Branch,
  type Fragment,
  type InteractionRef,
  isFragment,
  isRef,
  type Message,
  type MessageKind,
  type Note,
  type Participant,
  type ParticipantGroup,
  type ParticipantKind,
  type SequenceDiagram,
  type SequenceItem,
} from './model';
import { messageNumbers, numberedText } from './numbers';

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
    actor: ACTOR_FIGURE,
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
  return drawSequenceDiagram(diagram, options);
}

/**
 * A comparison of sequence diagrams; `ghosts` is what is only there to be shown as removed. A branch
 * is named in it and in `marks` by its list of messages.
 */
export interface SequenceComparison extends Comparison<SequenceDiagram> {
  readonly ghosts: ReadonlySet<SequenceItem | Branch['messages']>;
}

/**
 * {@link renderSequenceDiagramSvg}, with a `comparison` for a diagram that holds two states: what it
 * marks stands out, the rest is muted, and a legend says what the marks mean.
 */
export function drawSequenceDiagram(
  diagram: SequenceDiagram,
  options: SvgOptions,
  comparison?: SequenceComparison,
): string {
  const theme = THEMES[options.theme ?? 'light'];
  const prefix = options.idPrefix ?? '';
  const layout = layoutSequenceDiagram(diagram, comparison?.ghosts);
  const numbers = messageNumbers(diagram, comparison?.ghosts);
  const paint: Paint | undefined = comparison && {
    marks: comparison.marks,
    colors: MARK_COLORS[options.theme ?? 'light'],
  };

  // From back to front.
  const groups: string[] = [];
  const frames: string[] = [];
  const messages: string[] = [];
  const references: string[] = [];
  const heads: string[] = [];
  const crosses: string[] = [];
  const notes: string[] = [];

  for (const { elementId, path } of sequenceElements(diagram)) {
    const box = layout.elements.get(elementId);
    if (!box) continue;
    const value = elementValue(diagram, path);
    if (path[0] === 'participants') {
      heads.push(head(value as Participant, box, theme, paint));
    } else if (path[0] === 'groups') {
      groups.push(group(value as ParticipantGroup, box, theme, paint));
    } else if (path[0] === 'notes') {
      notes.push(note(value as Note, box, theme, paint));
    } else if (isFragment(value as SequenceItem)) {
      const dividers = layout.dividers.get(elementId) ?? [];
      frames.push(frame(value as Fragment, box, dividers, theme, paint));
    } else if (isRef(value as SequenceItem)) {
      references.push(reference(value as InteractionRef, box, theme, paint));
    } else {
      const message = value as Message;
      const route = layout.routes.get(message.id)!;
      const text = numberedText(message.text ?? '', numbers.get(message.id));
      messages.push(arrow(message, text, route, box, theme, prefix, paint));
      if (message.kind === 'destroy') crosses.push(cross(message, route, layout, theme, paint));
    }
  }

  const { annotations } = layout;
  const { behind = [], front = [] } = annotations
    ? drawAnnotations(diagram.annotations ?? [], annotations, theme, paint)
    : {};

  const parts = [
    ...behind.map(({ svg }) => svg),
    ...groups,
    ...lifelines(diagram, layout, theme, paint),
    ...activations(layout, theme),
    ...frames,
    ...references,
    ...messages,
    ...heads,
    ...crosses,
    ...notes,
    ...front.map(({ svg }) => svg),
  ];
  let view = layout.bounds;
  if (paint) {
    const key = legend(view, theme, paint.colors);
    parts.push(key.svg);
    view = viewOf([view, key.box]);
  }

  const alternative = alternativeText(diagram, describeSequencePicture(comparison?.now ?? diagram));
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
      markerDefs(MARKERS, prefix, { line: theme.muted, hollow: theme.card }),
      ...(paint
        ? MARKS.map((mark) =>
            markerDefs(MARKERS, `${prefix}${mark}-`, {
              line: paint.colors[mark],
              hollow: theme.card,
            }),
          )
        : []),
    ].join('\n'),
    parts,
  );
}

const rectElement = ({ x, y, width, height }: Rect, attributes: string): string =>
  `<rect x="${num(x)}" y="${num(y)}" width="${num(width)}" height="${num(height)}"${attributes}/>`;

function lifelines(
  { participants }: SequenceDiagram,
  layout: SequenceDiagramLayout,
  theme: SvgTheme,
  paint?: Paint,
): string[] {
  const marks = new Map(participants.map((p) => [p.id, paint?.marks.get(p)]));
  return [...layout.lifelines].map(([id, { x, top, bottom }]) => {
    const stroke =
      marks.get(id) === 'removed'
        ? `stroke="${paint!.colors.removed}" stroke-dasharray="${REMOVED_DASH}"`
        : `stroke="${theme.muted}" stroke-dasharray="4 4"${paint ? ` opacity="${FADED}"` : ''}`;
    return `<path d="M${num(x)} ${num(top)}V${num(bottom)}" ${stroke}/>`;
  });
}

/** The box of a group with its name at the top, behind the heads and lifelines. */
function group(value: ParticipantGroup, box: Rect, theme: SvgTheme, paint?: Paint): string {
  const { name, color } = value;
  const mark = paint?.marks.get(value);
  const muted = paint !== undefined && !mark;
  const stroke = color && !muted ? accentColor(color, theme) : theme.border;
  return (
    '<g>' +
    rectElement(
      box,
      ` rx="${RADIUS}" fill="${theme.muted}" fill-opacity="0.06" stroke="${stroke}" stroke-width="1.5"`,
    ) +
    (mark ? outline(mark, box, RADIUS, paint!.colors) : '') +
    textLines(name, box.x + box.width / 2, box.y + PADDING / 2, LINE, {
      size: 13,
      weight: 700,
      fill: muted ? theme.muted : theme.text,
      anchor: 'middle',
    }) +
    (mark ? badge(mark, box.x, box.y, paint!.colors, theme) : '') +
    '</g>'
  );
}

const activations = (layout: SequenceDiagramLayout, theme: SvgTheme): string[] =>
  layout.activations.map(({ rect }) =>
    rectElement(rect, ` fill="${theme.card}" stroke="${theme.muted}"`),
  );

function head(participant: Participant, box: Rect, theme: SvgTheme, paint?: Paint): string {
  const { name, kind } = participant;
  const mark = paint?.marks.get(participant);
  const muted = paint !== undefined && !mark;
  const center = box.x + box.width / 2;
  const icon =
    kind === 'participant'
      ? ''
      : `<path transform="translate(${num(center)} ${num(box.y + PADDING + 16)})" d="${PARTICIPANT_ICONS[kind]}" fill="none" stroke="${muted ? theme.muted : theme.primary}" stroke-width="1.5"/>`;
  const top = box.y + box.height - PADDING - textSize(name).height;
  return (
    '<g>' +
    rectElement(box, ` rx="${RADIUS}" fill="${theme.card}" stroke="${theme.border}"`) +
    (mark ? outline(mark, box, RADIUS, paint!.colors) : '') +
    icon +
    textLines(name, center, top, LINE, {
      size: 13,
      weight: 700,
      fill: muted ? theme.muted : theme.text,
      anchor: 'middle',
    }) +
    (mark ? badge(mark, box.x, box.y, paint!.colors, theme) : '') +
    '</g>'
  );
}

/** The line of a message with its text: above a straight arrow, to the right of a loop. */
function arrow(
  message: Message,
  text: string,
  route: readonly Point[],
  box: Rect,
  theme: SvgTheme,
  prefix: string,
  paint?: Paint,
): string {
  const { from, to, kind } = message;
  const { end, dashed } = SEQUENCE_MESSAGE_STYLES[kind];
  const mark = paint?.marks.get(message);
  const size = textSize(text);
  const self = from === to;
  const x = self ? box.x + box.width - size.width : box.x + box.width / 2;
  const top = self ? box.y + (box.height - size.height) / 2 : box.y;
  const label = text
    ? textLines(text, x, top, LINE, {
        size: 12,
        fill: paint && !mark ? theme.muted : theme.text,
        anchor: self ? undefined : 'middle',
      })
    : '';
  const stroke = mark
    ? `stroke="${paint!.colors[mark]}" stroke-width="2"`
    : `stroke="${theme.muted}" stroke-width="1.5"${paint ? ` opacity="${FADED}"` : ''}`;
  const dash = mark === 'removed' ? REMOVED_DASH : dashed ? '6 4' : '';
  let sign = '';
  if (mark) {
    // Before the text; without one, on the line.
    const at = text
      ? { x: (self ? x : x - size.width / 2) - BADGE - 2, y: top + LINE / 2 }
      : middle(route);
    sign = badge(mark, at.x, at.y, paint!.colors, theme);
  }
  return (
    `<g><path d="${roundedPath(route, CORNER)}" fill="none" ${stroke}` +
    `${dash ? ` stroke-dasharray="${dash}"` : ''}${markerAttribute('end', end, mark ? `${prefix}${mark}-` : prefix)}/>${label}${sign}</g>`
  );
}

/** At the end of a `destroy` arrow, on the lifeline of its receiver. */
function cross(
  message: Message,
  route: readonly Point[],
  layout: SequenceDiagramLayout,
  theme: SvgTheme,
  paint?: Paint,
): string {
  const { x } = layout.lifelines.get(message.to)!;
  const { y } = route[route.length - 1]!;
  const mark = paint?.marks.get(message);
  const color = mark ? paint!.colors[mark] : paint ? theme.muted : theme.text;
  return (
    `<path d="M${num(x - CROSS)} ${num(y - CROSS)}L${num(x + CROSS)} ${num(y + CROSS)}` +
    `M${num(x + CROSS)} ${num(y - CROSS)}L${num(x - CROSS)} ${num(y + CROSS)}" stroke="${color}" stroke-width="2"/>`
  );
}

/** A frame with its operator in a tab, the condition beside it and a line above each branch. */
function frame(
  value: Fragment,
  box: Rect,
  dividers: readonly number[],
  theme: SvgTheme,
  paint?: Paint,
): string {
  const { fragment, label, else: branches = [] } = value;
  const mark = paint?.marks.get(value);
  const text = paint && !mark ? theme.muted : theme.text;
  const { x, y, width } = box;
  const operator = textSize(fragment).width;
  // Where the condition starts: one character after the operator, as the layout measures it.
  const after = x + PADDING + operator + textSize(' ').width;
  const tabRight = after - 2;
  const tabHeight = LINE + PADDING / 2;
  /** A condition on the background, so that no lifeline runs through it. */
  const condition = (value: string, left: number, top: number) => {
    const line = `[${value}]`;
    return (
      rectElement({ x: left, y: top, ...textSize(line) }, ` fill="${theme.background}"`) +
      textLines(line, left, top, LINE, { size: 12, fill: text })
    );
  };
  const parts = [
    rectElement(box, ` fill="none" stroke="${theme.muted}"${paint ? ` opacity="${FADED}"` : ''}`),
    `<path d="M${num(x)} ${num(y)}H${num(tabRight)}V${num(y + tabHeight - FOLD)}L${num(tabRight - FOLD)} ${num(y + tabHeight)}H${num(x)}Z" fill="${theme.card}" stroke="${theme.muted}"/>`,
    textElement(fragment, x + PADDING, y + tabHeight / 2, {
      size: 12,
      weight: 700,
      fill: text,
    }),
  ];
  // Only the border: a tint would lie over everything the frame holds.
  if (mark) parts.push(outline(mark, box, 0, paint!.colors, false));
  if (label) parts.push(condition(label, after, y + PADDING / 4));
  /** The line above a branch, in the color of its mark and with its sign. */
  const line = (at: number, branch?: Mark) => {
    const stroke = branch ? paint!.colors[branch] : theme.muted;
    parts.push(
      `<path d="M${num(x)} ${num(at)}H${num(x + width)}" stroke="${stroke}" stroke-dasharray="${branch === 'removed' ? REMOVED_DASH : '6 4'}"/>`,
    );
  };
  const sign = (at: number, branch?: Mark) => {
    if (branch) parts.push(badge(branch, x, at, paint!.colors, theme));
  };
  // The first branch has no line of its own: a marked one gets it below the tab.
  const first = paint?.marks.get(value.messages);
  if (first) {
    const at = y + tabHeight + 2;
    line(at, first);
    sign(at, first);
  }
  dividers.forEach((at, i) => {
    const branch = branches[i];
    const marked = branch && paint?.marks.get(branch.messages);
    line(at, marked);
    if (branch?.label) parts.push(condition(branch.label, x + PADDING, at + PADDING / 2));
    sign(at, marked);
  });
  if (mark) parts.push(badge(mark, x, y, paint!.colors, theme));
  return `<g>${parts.join('')}</g>`;
}

/** A frame that covers the lifelines it is over, with `ref` in a tab and its text in the middle. */
function reference(value: InteractionRef, box: Rect, theme: SvgTheme, paint?: Paint): string {
  const mark = paint?.marks.get(value);
  const text = paint && !mark ? theme.muted : theme.text;
  const { x, y, width } = box;
  const tabRight = x + textSize('ref').width + 2 * PADDING;
  return (
    '<g>' +
    rectElement(box, ` fill="${theme.card}" stroke="${theme.muted}"`) +
    `<path d="M${num(x)} ${num(y)}H${num(tabRight)}V${num(y + REF_TAB - FOLD)}L${num(tabRight - FOLD)} ${num(y + REF_TAB)}H${num(x)}Z" fill="${theme.card}" stroke="${theme.muted}"/>` +
    textElement('ref', x + PADDING, y + REF_TAB / 2, { size: 12, weight: 700, fill: text }) +
    (mark ? outline(mark, box, 0, paint!.colors) : '') +
    textLines(value.ref, x + width / 2, y + REF_TAB, LINE, {
      size: 12,
      fill: text,
      anchor: 'middle',
    }) +
    (mark ? badge(mark, x, y, paint!.colors, theme) : '') +
    '</g>'
  );
}

function note(value: Note, box: Rect, theme: SvgTheme, paint?: Paint): string {
  const { x, y, width, height } = box;
  const right = x + width;
  const mark = paint?.marks.get(value);
  return (
    `<g><path d="M${num(x)} ${num(y)}H${num(right - FOLD)}L${num(right)} ${num(y + FOLD)}V${num(y + height)}H${num(x)}Z" fill="${theme.card}" stroke="${theme.border}"/>` +
    `<path d="M${num(right - FOLD)} ${num(y)}V${num(y + FOLD)}H${num(right)}" fill="none" stroke="${theme.border}"/>` +
    (mark ? outline(mark, box, 0, paint!.colors) : '') +
    textLines(value.text, x + PADDING, y + PADDING, LINE, {
      size: 12,
      fill: mark ? theme.text : theme.muted,
    }) +
    (mark ? badge(mark, x, y, paint!.colors, theme) : '') +
    '</g>'
  );
}
