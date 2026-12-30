import {
  parseClassDiagram,
  serializeClassDiagram,
  validateClassDiagram,
} from '@gravionlabs/cartouche-uml';
import * as fc from 'fast-check';
import { beforeAll, describe, expect, it } from 'vitest';
import { TooManyTypesError } from './class-diagram';
import { type CodeFile, importCode, type ImportedCode } from './import';
import { LANGUAGES } from './languages';
import type { CodeParser } from './parser';
import { loadTestParser } from './testing-parser';
import { csharpSamples } from './testing-samples';

let parser: CodeParser;
beforeAll(async () => {
  parser = await loadTestParser(LANGUAGES[0]!);
});

/** What changes the meaning of the code around it. */
const TOKENS = [
  '{',
  '}',
  '(',
  ')',
  '<',
  '>',
  ';',
  '"',
  '"""',
  "'",
  '/*',
  '*/',
  '//',
  '@',
  '\0',
  '\r',
  '😀',
  '\n#if X\n',
  '\n#elif Y\n',
  '\n#else\n',
  '\n#endif\n',
  '\n#',
  '\n',
  ' partial ',
  ' class ',
  ' enum E { ',
  ' namespace N; ',
  ' namespace N { ',
  ' record struct ',
  ' public ',
  ' interface I { ',
  ' int x; ',
  ' void M(int a) ',
  ' params string[] p ',
  ' this[int i] ',
  ' operator + ',
  '(int X, string Y)',
  ' : ',
  ' using A = ',
  ' global using ',
  '[]',
  '?',
  'List<',
];

/** A piece of a sample file. */
const piece = fc
  .tuple(fc.constantFrom(...csharpSamples), fc.nat(), fc.nat())
  .map(([{ content }, a, b]) => {
    const [from, to] = [a % (content.length + 1), b % (content.length + 1)];
    return content.slice(Math.min(from, to), Math.max(from, to));
  });

/** Pieces of the sample files and tokens, one after the other. */
const content = fc
  .array(fc.oneof(piece, fc.constantFrom(...TOKENS), fc.string({ maxLength: 5 })), {
    maxLength: 12,
  })
  .map((parts) => parts.join(''));

/** A sample file with some characters replaced. */
const changed = fc
  .tuple(
    fc.constantFrom(...csharpSamples),
    fc.array(fc.tuple(fc.nat(), fc.nat(5), fc.constantFrom(...TOKENS)), { maxLength: 5 }),
  )
  .map(([sample, changes]) =>
    changes.reduce((text, [at, length, token]) => {
      const start = at % (text.length + 1);
      return text.slice(0, start) + token + text.slice(start + length);
    }, sample.content),
  );

const files = fc
  .array(fc.oneof(content, changed), { maxLength: 4 })
  .map((contents) => contents.map((text, i): CodeFile => ({ path: `${i}.cs`, content: text })));

const options = fc.record({
  publicOnly: fc.boolean(),
  withoutMembers: fc.boolean(),
  dependencies: fc.boolean(),
});

async function run(
  input: readonly CodeFile[],
  chosen: { publicOnly: boolean; withoutMembers: boolean; dependencies: boolean },
): Promise<ImportedCode | undefined> {
  try {
    return await importCode(input, { name: 'Any', ...chosen }, () => Promise.resolve(parser));
  } catch (error) {
    if (error instanceof TooManyTypesError) return undefined;
    throw error;
  }
}

describe('importCode, property-based', () => {
  it('reads members from the sample files', async () => {
    const all = { publicOnly: false, withoutMembers: false, dependencies: true };
    const result = await run(csharpSamples, all);
    const members = result!.diagram.classes.flatMap((c) => [...c.attributes, ...c.methods]);
    expect(members.length).toBeGreaterThan(20);
    expect(parseClassDiagram(serializeClassDiagram(result!.diagram))).toEqual(result!.diagram);
  });

  it('reads any mix of the sample files', async () => {
    await fc.assert(
      fc.asyncProperty(files, options, async (input, chosen) => {
        const result = await run(input, chosen);
        if (!result) return;
        const { diagram, warnings } = result;
        const lines = new Map(input.map((file) => [file.path, file.content.split('\n').length]));
        for (const { path, line, message } of warnings) {
          expect(line).toBeGreaterThanOrEqual(1);
          expect(line).toBeLessThanOrEqual(lines.get(path) ?? 0);
          expect(message).not.toContain('the parser cannot read it');
        }
        const errors = validateClassDiagram(diagram).filter(({ severity }) => severity === 'error');
        expect(errors).toEqual([]);
        const ids = diagram.relations.map(({ id }) => id);
        expect(new Set(ids).size).toBe(ids.length);
        const text = serializeClassDiagram(diagram);
        expect(parseClassDiagram(text)).toEqual(diagram);

        const backward = await run([...input].reverse(), chosen);
        expect(backward && serializeClassDiagram(backward.diagram)).toBe(text);
        expect(backward?.warnings).toEqual(warnings);
      }),
      { numRuns: 300 },
    );
  });
});
