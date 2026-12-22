// JSON, the second form of a document for exchange (ADR 0005): read like YAML, written in one fixed form.

import { describe, expect, it } from 'vitest';
import {
  DiagramFormatError,
  createKindRegistry,
  locatePath,
  openDocument,
  readYaml,
  writeJson,
  writeYaml,
} from '@gravionlabs/cartouche-format';
import { noteKind } from './testing-kind';

const errorOf = (text: string): DiagramFormatError => {
  try {
    readYaml(text);
  } catch (error) {
    if (error instanceof DiagramFormatError) return error;
  }
  throw new Error('The text was read');
};

describe('writeJson', () => {
  it('writes two spaces, the keys in their order and one line break at the end', () => {
    expect(writeJson({ kind: 'note', version: 1, list: [{ b: 1, a: 'x' }] })).toBe(
      `{
  "kind": "note",
  "version": 1,
  "list": [
    {
      "b": 1,
      "a": "x"
    }
  ]
}
`,
    );
  });

  it('gives a value that reads as the same, as the YAML form does', () => {
    const odd = '\t"\\/ \r\n \u0000 \u007f \u0085 \u2028 \ufeff 😀 \ud800 - #: ';
    const document = { odd, [odd]: [true, false, 0, -1.5, 1e21, ''], no: 'no', one: '1' };

    expect(readYaml(writeJson(document))).toEqual(document);
    expect(readYaml(writeYaml(document))).toEqual(document);
  });
});

describe('reading JSON', () => {
  it.each([
    ['indented with spaces', '{\n  "a": [1, 2]\n}\n'],
    ['indented with tabs', '{\n\t"a": [\n\t\t1,\n\t\t2\n\t]\n}\n'],
    ['on one line', '{"a":[1,2]}'],
    ['with a byte order mark and CRLF', '\ufeff{\r\n  "a": [1, 2]\r\n}\r\n'],
  ])('reads a text %s', (_, text) => {
    expect(readYaml(text)).toEqual({ a: [1, 2] });
  });

  it('opens a document by its field kind, whatever the form', () => {
    const registry = createKindRegistry([noteKind('note')]);

    expect(openDocument('{"kind":"note","name":"A"}', registry).model).toEqual({ name: 'A' });
  });

  it.each([
    ['a missing colon', '{\n  "a" 1\n}', 2, 7],
    ['a missing comma', '{\n  "a": 1\n  "b": 2\n}', 2, 8],
    ['a text without its end', '{\n  "a": "x\n}', 3, 2],
    ['a second value', '{"a": 1} x', 1, 10],
    ['a key twice', '{\n  "a": 1,\n  "a": 2\n}', 3, 3],
  ])('places %s', (_, text, line, column) => {
    const error = errorOf(text);

    expect(error.message).toMatch(/^Not valid JSON: /);
    expect(error.range).toMatchObject({ line, column });
  });

  it('places a value that a kind refuses', () => {
    const text = '{\n  "items": [\n    { "name": 7 }\n  ]\n}';

    expect(locatePath(text, ['items', 0, 'name'])).toMatchObject({ line: 3, column: 15 });
  });

  it('keeps the limits of the reader', () => {
    expect(errorOf(`${'['.repeat(101)}${']'.repeat(101)}`).message).toContain('levels deep');
  });
});
