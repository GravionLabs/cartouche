import fc from 'fast-check';
import { Lexer, LineCounter, Parser, parseDocument } from 'yaml';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DiagramFormatError,
  YAML_LIMITS,
  hasYamlComments,
  locatePath,
  pathAt,
  readYaml,
} from '@gravionlabs/cartouche-format';

// The package is typed without DOM and Node; both have these two.
declare const process: { env: Record<string, string | undefined> };
declare const console: { log(...line: unknown[]): void };

const failure = (text: string): DiagramFormatError | null => {
  try {
    readYaml(text);
    return null;
  } catch (error) {
    return error as DiagramFormatError;
  }
};

/** Makes the reader forget the text it read last. */
const forget = () => void readYaml('');

/** Texts of the signs that mean something in YAML. */
const yamlish = fc
  .array(
    fc.constantFrom(
      'a',
      'b',
      ' ',
      '  ',
      '\n',
      ': ',
      '- ',
      '#',
      ' #',
      '|',
      '>',
      '"',
      "'",
      '[',
      ']',
      '{',
      '}',
      ', ',
      '&x',
      '*x',
      '!t ',
      '? ',
      '---',
      '...',
      '%YAML 1.2',
      '\t',
      '\r\n',
      '\uFEFF',
    ),
    { maxLength: 25 },
  )
  .map((parts) => parts.join(''));

afterEach(() => {
  vi.restoreAllMocks();
  delete process.env['LOG_TOKENS'];
});

describe('a text that was read', () => {
  it('is not parsed again for its comments and positions', () => {
    const text = '# mine\nitems:\n  - id: a\n';
    forget();
    const lex = vi.spyOn(Lexer.prototype, 'lex');

    readYaml(text);
    expect(hasYamlComments(text)).toBe(true);
    expect(locatePath(text, ['items', 0, 'id'])).toMatchObject({ line: 3, column: 9 });
    expect(pathAt(text, 3, 9)).toEqual(['items', 0, 'id']);

    expect(lex).toHaveBeenCalledTimes(1);
  });

  it('is parsed once when its comments are asked for before its positions', () => {
    const text = 'a: 1 # mine\n';
    forget();
    const next = vi.spyOn(Parser.prototype, 'next');

    expect(hasYamlComments(text)).toBe(true);
    expect(next).not.toHaveBeenCalled();

    expect(locatePath(text, ['a'])).toMatchObject({ line: 1 });
    const words = next.mock.calls.length;
    expect(pathAt(text, 1, 1)).toEqual(['a']);
    expect(next).toHaveBeenCalledTimes(words);
  });

  it('is not parsed again for positions when it was refused', () => {
    const text = 'a: [\n';
    forget();
    const lex = vi.spyOn(Lexer.prototype, 'lex');

    expect(failure(text)).toBeInstanceOf(DiagramFormatError);
    expect(locatePath(text, ['a'])).toBeNull();
    expect(pathAt(text, 1, 1)).toBeNull();

    expect(lex).toHaveBeenCalledTimes(1);
  });

  it('gives way to the next one', () => {
    readYaml('a: 1\n');
    expect(locatePath('\n\na: 1\n', ['a'])).toMatchObject({ line: 3 });
    expect(locatePath('a: 1\n', ['a'])).toMatchObject({ line: 1 });
  });

  it('has a comment if and only if it has one unread', () => {
    fc.assert(
      fc.property(yamlish, (text) => {
        forget();
        const unread = hasYamlComments(text);
        failure(text);
        expect(hasYamlComments(text)).toBe(unread);
      }),
      { numRuns: 2000 },
    );
  });

  it('says about its syntax what the library says', () => {
    const check = (text: string) => {
      const lines = new LineCounter();
      const document = parseDocument(text, {
        lineCounter: lines,
        logLevel: 'error',
        resolveKnownTags: false,
        prettyErrors: false,
        uniqueKeys: false,
      });
      const problem = document.errors[0] ?? document.warnings[0];
      if (!problem) return;
      const reason = problem.message.split('\n')[0]!;
      const at = lines.linePos(Math.max(problem.pos[0], 0));
      const where = problem.pos[0] < 0 ? '' : ` at line ${at.line}, column ${at.col}`;
      expect(failure(text)?.message.replace(/^Not valid (YAML|JSON): /, '')).toBe(reason + where);
    };
    for (const text of ['a: 1\n---\nb: 2\n', 'a: 1\n---\nb: 2\n---\nc: [\n', '---\n---\n']) {
      check(text);
    }
    fc.assert(fc.property(yamlish, check), { numRuns: 2000 });
  });

  it('is refused when a second document is too deep', () => {
    const deep = YAML_LIMITS.maxDepth + 1;
    expect(failure(`a: 1\n---\n${'['.repeat(deep)}`)?.message).toMatch(/levels deep/);
  });

  it('does not set off the debug output of the library, and leaves the environment', () => {
    const env = process.env;
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    env['LOG_TOKENS'] = '1';

    readYaml('a: 1\n');
    expect(failure(`${'['.repeat(YAML_LIMITS.maxDepth + 1)}`)).not.toBeNull();

    expect(log).not.toHaveBeenCalled();
    expect(process.env).toBe(env);
  });
});
