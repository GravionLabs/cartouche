import { describe, expect, it } from 'vitest';
import { DiagramFormatError, YAML_LIMITS, readYaml } from '@gravionlabs/cartouche-format';

/** The error of a text that must be refused; anything but a `DiagramFormatError` fails. */
function refusal(text: string): DiagramFormatError {
  let error: unknown;
  try {
    readYaml(text);
  } catch (e) {
    error = e;
  }
  expect(error).toBeInstanceOf(DiagramFormatError);
  return error as DiagramFormatError;
}

const { maxBytes, maxDepth, maxAliases } = YAML_LIMITS;

describe('readYaml', () => {
  it('reads YAML and JSON', () => {
    expect(readYaml('a: [1, two]\n')).toEqual({ a: [1, 'two'] });
    expect(readYaml('{ "a": [1, "two"] }')).toEqual({ a: [1, 'two'] });
    expect(readYaml('\uFEFFa: 1')).toEqual({ a: 1 });
    expect(readYaml('')).toBeNull();
  });

  it('keeps a null key apart from "null", and allows the directive of version 1.2', () => {
    expect(readYaml('~: a\n"null": b\n')).toEqual({ '': 'a', null: 'b' });
    expect(readYaml('%YAML 1.2\n---\ny: 2020-01-01\n')).toEqual({ y: '2020-01-01' });
  });

  it('resolves a few aliases', () => {
    expect(readYaml('a: &x {b: 1}\nc: *x\n')).toEqual({ a: { b: 1 }, c: { b: 1 } });
  });
});

describe('syntax errors', () => {
  it('are one line, with the position', () => {
    const error = refusal('a: 1\nb: [\n  - c: d\n');
    expect(error.message).toMatch(/^Not valid YAML: .* at line 3, column \d+$/);
    expect(error.range).toMatchObject({ line: 3 });
  });

  it.each([
    ['two documents', 'a: 1\n---\nb: 2\n', /multiple documents/],
    ['an unknown tag', 'a: !thing 1\n', /tag/i],
    ['a tag for another type', 'a: !!binary aGk=\n', /tag/i],
    ['an alias without an anchor', 'a: *nope\n', /alias/i],
    ['a key twice', 'a: 1\nb: 2\na: 3\n', /the key "a" appears twice at line 3, column 1/],
    ['two keys that are one', '1: a\n"1": b\n', /the key "1" appears twice/],
    ['a null key and an empty one', '~: a\n"": b\n', /the key "" appears twice/],
    ['the version 1.1', '%YAML 1.1\n---\na: !!binary aGk=\n', /version 1\.1/],
    ['the version 1.1 for plain words', '%YAML 1.1\n---\ny: 2020-01-01\n', /version 1\.1/],
    ['a mapping as a key', '? {a: 1}\n: b\n', /a key must be a plain value/],
    ['an unclosed string', 'a: "b\n', /^Not valid YAML: /],
  ])('refuses %s', (_what, text, message) => {
    expect(refusal(text).message).toMatch(message);
  });

  it('gives the place of an alias without an anchor before it', () => {
    const text = 'a: &known 1\nb: *known\nc: [2, *later]\nd: &later 3\n';

    expect(refusal(text).range).toEqual({ line: 3, column: 8, endLine: 3, endColumn: 14 });
  });
});

describe('many syntax errors on one long line', () => {
  const size = 1_000_000;

  it.each([
    ['commas', `[${','.repeat(size)}]`],
    ['closing brackets', ']'.repeat(size)],
    ['commas in a mapping', `{${','.repeat(size)}}`],
    ['question marks', `[${'? '.repeat(size / 2)}`],
    ['anchors', `[${'&a '.repeat(size / 3)}`],
  ])(
    'are refused in linear time: %s',
    (_what, text) => {
      expect(refusal(text).range).toMatchObject({ line: 1 });
    },
    30_000,
  );
});

describe('the limit of the size', () => {
  const comment = (length: number) => `#${'x'.repeat(length - 1)}`;

  it('is in bytes of UTF-8, and inclusive', () => {
    expect(readYaml(comment(maxBytes))).toBeNull();
    expect(refusal(comment(maxBytes + 1)).message).toMatch(/larger than 5 MB/);
    expect(readYaml(`#${'é'.repeat((maxBytes - 2) / 2)}x`)).toBeNull();
    expect(refusal(`#${'é'.repeat(maxBytes / 2)}`).message).toMatch(/larger than 5 MB/);
    expect(refusal(`#${'😀'.repeat(maxBytes / 4)}`).message).toMatch(/larger than 5 MB/);
  });
});

describe('the limit of the depth', () => {
  const flow = (depth: number) => `${'['.repeat(depth)}${']'.repeat(depth)}`;
  const block = (depth: number) => `${'- '.repeat(depth)}x`;

  it.each([
    ['flow lists', flow],
    ['block lists', block],
  ])('allows %s up to the limit', (_what, nested) => {
    expect(readYaml(nested(maxDepth))).toBeInstanceOf(Array);
    expect(refusal(nested(maxDepth + 1)).message).toMatch(/nested more than 100 levels/);
  });

  it.each([
    ['100 000 open brackets', '['.repeat(100_000)],
    ['a text of brackets at the size limit', '['.repeat(maxBytes)],
    ['10 000 block lists', block(10_000)],
    ['10 000 flow mappings', `${'{a: '.repeat(10_000)}x${'}'.repeat(10_000)}`],
  ])('refuses %s with a message, not a crash', (_what, text) => {
    expect(refusal(text).message).toMatch(/nested more than/);
  });

  it('counts the depth that aliases add', () => {
    const half = maxDepth / 2;
    const text = (inner: number) =>
      `a: &a ${flow(half)}\nb: ${'['.repeat(inner)}*a${']'.repeat(inner)}\n`;
    expect(readYaml(text(half - 1))).toBeTruthy();
    expect(refusal(text(half)).message).toMatch(/nested more than/);
  });
});

describe('the limit of the aliases', () => {
  const uses = (count: number) => `a: &a x\nb: [${Array(count).fill('*a').join(', ')}]\n`;

  it('allows fewer aliases than the limit and refuses that many', () => {
    expect(readYaml(uses(maxAliases - 1))).toBeTruthy();
    expect(refusal(uses(maxAliases)).message).toMatch(/alias count/i);
  });

  it('counts the aliases of all anchors together', () => {
    const pairs = (count: number) =>
      Array.from({ length: count }, (_, i) => `- &a${i} x\n- *a${i}`).join('\n');
    expect(readYaml(pairs(maxAliases - 1))).toBeTruthy();
    expect(refusal(pairs(maxAliases)).message).toMatch(/alias count/);
    expect(refusal(pairs(100_000)).message).toMatch(/alias count/);
  }, 30_000);

  it('refuses a "billion laughs" text quickly', () => {
    const names = 'a b c d e f g h i'.split(' ');
    const lines = names.map((name, i) => {
      const item = i === 0 ? 'x' : `*${names[i - 1]}`;
      return `${name}: &${name} [${Array(9).fill(item).join(', ')}]`;
    });
    expect(refusal(lines.join('\n')).message).toMatch(/alias/i);
  });

  it.each(['a: &a [*a]\n', 'a: &a {b: {c: *a}}\n'])(
    'refuses an alias inside itself: %j',
    (text) => {
      expect(refusal(text).message).toMatch(/contains it/);
    },
  );
});

describe('large flat documents', () => {
  it('are read in linear time', () => {
    const keys = Array.from({ length: 100_000 }, (_, i) => `k${i}: 1`).join('\n');
    expect(Object.keys(readYaml(keys) as object)).toHaveLength(100_000);
  }, 30_000);
});
