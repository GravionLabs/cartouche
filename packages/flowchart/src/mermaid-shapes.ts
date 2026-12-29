// The shapes of Mermaid's flowcharts, in brackets and by name, and the nearest one of Cartouche.

import type { FlowchartShape } from './model';
import { type RawText, readText, type TextCursor } from './mermaid-text';

export interface ReadShape {
  readonly shape: FlowchartShape;
  /** Mermaid draws another shape, which Cartouche does not have. */
  readonly nearest?: boolean;
}

const exact = (shape: FlowchartShape): ReadShape => ({ shape });
const near = (shape: FlowchartShape): ReadShape => ({ shape, nearest: true });

// A text without quotes, up to what ends it. No branch can match what another one does.
const PLAIN = /[^[\](){}|"]*/y;
const ELLIPSE = /(?:[^[\](){}"-]|-(?!\)))*/y;
/** In a slanted shape `/` and `\` are text but right before `]`. */
const SLANTED = /(?:[^[\](){}"/\\]|[/\\](?!\]))*/y;
/** `borders:lt|`, which only says which sides are drawn. */
const BORDERS = /[^\n|\]"]*\|/y;

interface Bracket {
  readonly open: string;
  readonly closes: Readonly<Record<string, ReadShape>>;
  readonly plain?: RegExp;
}

/** In the order Mermaid tries them. */
const BRACKETS: readonly Bracket[] = [
  { open: '(-', closes: { '-)': near('terminator') }, plain: ELLIPSE },
  { open: '([', closes: { '])': exact('terminator') } },
  { open: '[[', closes: { ']]': exact('subprocess') } },
  { open: '[|', closes: { ']': exact('process') } },
  { open: '>', closes: { ']': near('process') } },
  { open: '[(', closes: { ')]': exact('database') } },
  { open: '(((', closes: { ')))': near('circle') } },
  {
    open: '[/',
    closes: { '/]': exact('input-output'), '\\]': near('input-output') },
    plain: SLANTED,
  },
  {
    open: '[\\',
    closes: { '\\]': near('input-output'), '/]': near('input-output') },
    plain: SLANTED,
  },
  { open: '((', closes: { '))': exact('circle') } },
  { open: '(', closes: { ')': near('process') } },
  { open: '[', closes: { ']': exact('process') } },
  { open: '{{', closes: { '}}': near('decision') } },
  { open: '{', closes: { '}': exact('decision') } },
];

/** What the cursor is at, when a text without quotes ended too early. */
export function failInText(cursor: TextCursor, start: number, open: string): never {
  if (cursor.atEnd) cursor.fail(open, start);
  cursor.fail(
    'Quotes are missing around a text with this character, or the text does not end here',
  );
}

/** The shape and the text in brackets right at the cursor, if there are any. */
export function readBrackets(
  cursor: TextCursor,
): (ReadShape & { readonly text: RawText }) | undefined {
  const start = cursor.at;
  const bracket = BRACKETS.find(({ open }) => cursor.take(open));
  if (!bracket) return undefined;
  if (bracket.open === '[|' && !cursor.match(BORDERS)) cursor.fail('A "|" is expected');
  const text = readText(cursor, bracket.plain ?? PLAIN);
  for (const [close, shape] of Object.entries(bracket.closes)) {
    if (cursor.take(close)) return { ...shape, text };
  }
  return failInText(cursor, start, 'The node is not closed');
}

/** The names of `@{ shape: … }`, by the shape they become. */
const EXACT: Readonly<Record<FlowchartShape, string>> = {
  process: 'rect proc process rectangle',
  decision: 'diam decision diamond question',
  terminator: 'stadium terminal pill',
  'input-output': 'lean-r lean-right in-out',
  database: 'cyl db database cylinder',
  subprocess: 'fr-rect subprocess subproc framed-rectangle subroutine',
  circle: 'circle circ',
};
const NEAREST: Partial<Record<FlowchartShape, string>> = {
  decision: 'hex hexagon prepare choice bpmn-gateway',
  terminator: 'ellipse delay half-rounded-rectangle',
  'input-output':
    'lean-l lean-left out-in trap-b priority trapezoid-bottom trapezoid trap-t manual ' +
    'trapezoid-top inv-trapezoid sl-rect manual-input sloped-rectangle curv-trap ' +
    'curved-trapezoid display doc document docs documents st-doc stacked-document lin-doc ' +
    'lined-document tag-doc tagged-document flag paper-tape',
  database:
    'datastore data-store bucket h-cyl das horizontal-cylinder lin-cyl disk lined-cylinder ' +
    'win-pane internal-storage window-pane bow-rect stored-data bow-tie-rectangle bpmn-data-store',
  subprocess:
    'lin-rect lined-rectangle lined-process lin-proc shaded-process div-rect div-proc ' +
    'divided-rectangle divided-process st-rect procs processes stacked-rectangle',
  circle:
    'dbl-circ double-circle doublecircle sm-circ start small-circle fr-circ stop framed-circle ' +
    'f-circ junction filled-circle cross-circ summary crossed-circle bpmn-start ' +
    'bpmn-intermediate bpmn-boundary bpmn-end',
};

const NAMES: ReadonlyMap<string, ReadShape> = new Map(
  (
    [
      [NEAREST, near],
      [EXACT, exact],
    ] as const
  ).flatMap(([names, read]) =>
    Object.entries(names).flatMap(([shape, list]) =>
      list.split(' ').map((name) => [name, read(shape as FlowchartShape)] as const),
    ),
  ),
);

/** The shape of a name; one that is not known, maybe of a newer Mermaid, is a process. */
export const shapeNamed = (name: string): ReadShape => NAMES.get(name) ?? near('process');
