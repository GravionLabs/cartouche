// What the property-based specs of the readers and writers share: awkward text, and input that no
// writer makes. Adapted from packages/core/src/diagram-yaml.property.spec.ts of Ariadne
// (https://github.com/GravionLabs/ariadne) at commit 58d8016414153d1d95d87b334252690f5e75b6d6.

import {
  type Annotation,
  DiagramFormatError,
  NODE_COLORS,
  type NodeColor,
} from '@gravionlabs/cartouche-format';
import * as fc from 'fast-check';
import { expect, it } from 'vitest';
import { parse, stringify } from 'yaml';

/** Random seeds; a failure prints the seed and the smallest example. */
export const RUNS = { numRuns: 300 };

/** Words and shapes that YAML would read as something other than this text if it were not quoted. */
const YAML_SPECIAL = [
  'yes',
  'no',
  'on',
  'off',
  'null',
  'Null',
  '~',
  'true',
  'False',
  '1e3',
  '0x10',
  '0o7',
  '12',
  '-0',
  '.inf',
  '-.inf',
  '.nan',
  '2026-10-04',
  '12:30:45',
  '1_000',
  '-',
  '- a',
  '? a',
  ': a',
  '[a, b]',
  '{a: b}',
  '*alias',
  '&anchor',
  '!tag',
  '!!str a',
  '|',
  '>',
  '%YAML',
  '---',
  '...',
  '"quoted"',
  "'single'",
  '"',
  "'",
  '\\',
  '<<',
  '__proto__',
  'constructor',
  '@',
  '`',
];

const AWKWARD = [
  'a: b',
  'a:',
  'a #b',
  '# a',
  ' lead',
  'trail ',
  '  ',
  ' ',
  '\n',
  '\n\n',
  ' \n ',
  'a\n',
  '\na',
  'two\nlines',
  'a\n\n  b\n',
  '  indented\nlines',
  'tab\there',
  '\ttab',
  'a\t',
  '\t\n',
  'a\r\nb',
  'a\rb',
  'é',
  'e\u0301',
  '日本語',
  '🚀',
  '👩‍👩‍👧',
  'a\u00a0b',
  'x\u2028y',
  'x\u2029y',
  'a\u0085b',
  '\ufeff',
  '\ufeffa',
  '\u0000',
  '\u0007',
  '\u001b',
  '\u007f',
  '\ud800',
  '\ufffe',
  ' \n',
  '  \n\n',
  '\n \n',
  ' \t\n',
];

export const text: fc.Arbitrary<string> = fc.oneof(
  { weight: 3, arbitrary: fc.string({ unit: 'grapheme', maxLength: 12 }) },
  { weight: 1, arbitrary: fc.string({ unit: 'binary', maxLength: 8 }) },
  { weight: 2, arbitrary: fc.constantFrom(...YAML_SPECIAL) },
  { weight: 3, arbitrary: fc.constantFrom(...AWKWARD) },
  {
    weight: 1,
    arbitrary: fc
      .array(fc.constantFrom(' ', '\n', '\t', '\r', 'a', ':', '#', '-', '"', "'"), { maxLength: 8 })
      .map((characters) => characters.join('')),
  },
  // Only white space, which a YAML writer can easily get wrong.
  {
    weight: 1,
    arbitrary: fc
      .array(fc.constantFrom(' ', '\n', '\t'), { minLength: 1, maxLength: 5 })
      .map((characters) => characters.join('')),
  },
  { weight: 3, arbitrary: fc.stringMatching(/^[a-z][a-z0-9-]{0,8}$/) },
);

/** For ids, names and the other texts that a reader requires. */
export const nonEmpty = text.filter((value) => value !== '');

/** A mapping in which every field that is not required is present or absent. */
export function record<T, K extends keyof T>(
  fields: { [P in keyof T]: fc.Arbitrary<T[P]> },
  required: K[],
) {
  return fc.record(fields, { requiredKeys: required, noNullPrototype: true });
}

/** Mostly one of the ids, sometimes one that nothing has. */
export function reference(ids: readonly string[]): fc.Arbitrary<string> {
  return ids.length === 0
    ? nonEmpty
    : fc.oneof(
        { weight: 4, arbitrary: fc.constantFrom(...ids) },
        { weight: 1, arbitrary: nonEmpty },
      );
}

export const color: fc.Arbitrary<NodeColor> = fc.oneof(
  fc.constantFrom(...NODE_COLORS),
  fc.stringMatching(/^#[0-9a-fA-F]{6}$/).map((value) => value as NodeColor),
);
const coordinate = fc.oneof(fc.integer({ min: -2000, max: 2000 }), fc.maxSafeInteger());
export const point = record({ x: coordinate, y: coordinate }, ['x', 'y']);

/** The bends of a line, at least one. */
export const bends = fc.array(point, { minLength: 1, maxLength: 3 });

/** Notes and frames, at least one, of a diagram whose elements have the ids `targets`. */
export function annotations(targets: readonly string[]): fc.Arbitrary<Annotation[]> {
  const note = record(
    {
      id: nonEmpty,
      type: fc.constant('note' as const),
      text: nonEmpty,
      to: reference(targets),
      color,
      position: point,
    },
    ['id', 'type', 'text'],
  );
  const frame = record(
    {
      id: nonEmpty,
      type: fc.constant('frame' as const),
      name: nonEmpty,
      color,
      around: fc.array(reference(targets), { minLength: 1, maxLength: 3 }),
    },
    ['id', 'type', 'around'],
  );
  return fc.array(fc.oneof(note, frame), { minLength: 1, maxLength: 3 }).map((items) => {
    const id = uniquely();
    targets.forEach(id);
    return items.map((item) => ({ ...item, id: id(item.id) }));
  });
}

/** The same for a kind whose notes all lead to an element and have no position. */
export const linkedAnnotations = (targets: readonly string[]): fc.Arbitrary<Annotation[]> =>
  annotations(targets).map((items) =>
    items.map((item) => {
      if (item.type === 'frame') return item;
      const { position: _, to = 'gone', ...rest } = item;
      return { ...rest, to };
    }),
  );

/** Each diagram as it is or with notes and frames about the elements that `targets` gives. */
export function annotated<Model extends object>(
  models: fc.Arbitrary<Model>,
  targets: (model: Model) => readonly string[],
): fc.Arbitrary<Model> {
  return models.chain((model) =>
    fc
      .option(annotations(targets(model)), { nil: undefined })
      .map((list) => (list ? { ...model, annotations: list } : model)),
  );
}

/** Makes ids unique, keeping what is awkward in them. */
export function uniquely(): (id: string) => string {
  const used = new Set<string>();
  return (id) => {
    let result = id;
    for (let i = 2; used.has(result); i += 1) result = `${id}${i}`;
    used.add(result);
    return result;
  };
}

/** `parse(serialize(m))` equals `m`, and serializing that again gives the same bytes. */
export function itRoundTrips<Model>(
  models: fc.Arbitrary<Model>,
  parseText: (text: string) => Model,
  serialize: (model: Model) => string,
): void {
  it('reads back what it wrote, and writes the same bytes again', () => {
    fc.assert(
      fc.property(models, (model) => {
        const written = serialize(model);
        const read = parseText(written);
        expect(read).toStrictEqual(model);
        expect(serialize(read)).toBe(written);
      }),
      RUNS,
    );
  });
}

/**
 * A place in a file or a document, from 0 to below 1, every part of it equally often. `fc.double` is
 * spread over the representable numbers, nearly all of them next to 0, and the bias of fast-check
 * prefers the ends of a range.
 */
const position = fc.noBias(fc.integer({ min: 0, max: 999_999 })).map((n) => n / 1_000_000);

/**
 * The whole contract of a reader for bad input: a model, or a `DiagramFormatError`.
 * `head` is the start of a document of the kind, `fields` the names of all its fields.
 */
export function itRefusesBadInput<Model>(
  models: fc.Arbitrary<Model>,
  parseText: (text: string) => unknown,
  serialize: (model: Model) => string,
  head: { kind: string; version: number; name: string },
  fields: readonly string[],
): void {
  /** What came of reading; anything but a `DiagramFormatError` that is thrown fails the property. */
  const outcome = (input: string): 'model' | 'refused' => {
    try {
      parseText(input);
      return 'model';
    } catch (error) {
      if (error instanceof DiagramFormatError) return 'refused';
      throw error;
    }
  };
  const outcomes = ['model', 'refused'];

  const headText = `kind: ${head.kind}\nversion: ${head.version}\nname: ${head.name}\n`;
  const syntax = fc
    .array(
      fc.oneof(
        fc.constantFrom(...fields.map((field) => `${field}: `), ...YAML_SPECIAL),
        fc.constantFrom('\n', '  ', '- ', ': ', '[', ']', '{', '}', ', ', '&a ', '*a', '<<: '),
        text,
      ),
      { maxLength: 30 },
    )
    .map((parts) => parts.join(''));

  it('gives a model or a format error for any text', () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.string({ unit: 'binary', maxLength: 200 }),
          syntax,
          syntax.map((rest) => headText + rest),
        ),
        (input) => {
          expect(outcomes).toContain(outcome(input));
        },
      ),
      RUNS,
    );
  });

  const scalar = fc.oneof(
    fc.constantFrom<unknown>(null, true, false, 0, -1, 1.5, 1e300, Infinity, NaN, '', [], {}),
    fc.integer(),
    text,
  );
  // Values with the names of the fields as keys, so that they get deep into the reader.
  const { value } = fc.letrec<{ value: unknown }>((tie) => ({
    value: fc.oneof(
      { maxDepth: 4, depthSize: 'small' },
      scalar,
      fc.array(tie('value'), { maxLength: 3 }),
      fc.dictionary(fc.oneof(fc.constantFrom(...fields), text), tie('value'), { maxKeys: 4 }),
    ),
  }));

  it('gives a model or a format error for any value written as YAML', () => {
    const document = fc
      .dictionary(fc.constantFrom(...fields), value, { maxKeys: 5 })
      .map((rest) => ({ ...head, ...rest }));
    fc.assert(
      fc.property(fc.oneof(fc.jsonValue(), value, document), (any) => {
        expect(outcomes).toContain(outcome(stringify(any)));
      }),
      RUNS,
    );
  });

  const valid = models.map(serialize);

  it('picks the position to change evenly, so that inner lines and nested values are hit', () => {
    const tenths = Array<number>(10).fill(0);
    fc.assert(
      fc.property(position, (where) => {
        tenths[Math.floor(where * 10)]! += 1;
      }),
      RUNS,
    );
    // 30 are expected in each.
    for (const hits of tenths) expect(hits).toBeGreaterThan(5);
  });

  it('gives a model or a format error for a file with a line deleted, doubled or cut', () => {
    fc.assert(
      fc.property(
        valid,
        position,
        position,
        fc.constantFrom('delete', 'double', 'cut line', 'cut file'),
        (file, where, column, how) => {
          const lines = file.split('\n');
          const at = Math.floor(where * lines.length);
          const line = lines[at]!;
          if (how === 'delete') lines.splice(at, 1);
          else if (how === 'double') lines.splice(at, 0, line);
          else lines[at] = line.slice(0, Math.floor(column * line.length));
          if (how === 'cut file') lines.length = at + 1;
          expect(outcomes).toContain(outcome(lines.join('\n')));
        },
      ),
      RUNS,
    );
  });

  it('gives a model or a format error for a file with a value replaced', () => {
    fc.assert(
      fc.property(valid, position, value, (file, where, replacement) => {
        const changed = stringify(replaceValue(parse(file), where, replacement));
        expect(outcomes).toContain(outcome(changed));
      }),
      RUNS,
    );
  });
}

/** The document with one of its values, picked by `where` (0 to 1), replaced. */
function replaceValue(document: unknown, where: number, replacement: unknown): unknown {
  let count = 0;
  const visit = (value: unknown, target: number): unknown => {
    if (count++ === target) return replacement;
    if (Array.isArray(value)) return value.map((item) => visit(item, target));
    if (typeof value !== 'object' || value === null) return value;
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, visit(v, target)]));
  };
  visit(document, -1);
  const target = Math.floor(where * count);
  count = 0;
  return visit(document, target);
}
