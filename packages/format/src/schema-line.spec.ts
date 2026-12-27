import { describe, expect, it } from 'vitest';
import { hasYamlComments } from './comments';
import { readYaml } from './read';
import { schemaLineOf, withoutSchemaLine, withSchemaLine } from './schema-line';

const LINE = '# yaml-language-server: $schema=https://example.test/a.schema.json';
const BODY = 'name: a\n';

describe('schemaLineOf', () => {
  it.each([
    LINE,
    '#yaml-language-server:$schema=./a.json',
    '#  yaml-language-server : $schema=a.json  ',
  ])('finds %j as it was written', (line) => {
    expect(schemaLineOf(`${line}\n${BODY}`)).toBe(line);
    expect(schemaLineOf(`${line}\r\n${BODY}`)).toBe(line);
    expect(schemaLineOf(`\uFEFF${line}\n${BODY}`)).toBe(line);
    expect(schemaLineOf(line)).toBe(line);
  });

  it.each([
    '',
    BODY,
    `\n${LINE}\n`,
    `${BODY}${LINE}\n`,
    ` ${LINE}\n`,
    `# mine\n${LINE}\n`,
    '# yaml-language-server: $schema=\n',
    '# yaml-language-server: something else\n',
  ])('finds none in %j', (text) => {
    expect(schemaLineOf(text)).toBeNull();
    expect(withoutSchemaLine(text)).toBe(text);
  });

  it('puts the line before a text and takes it away again', () => {
    expect(withSchemaLine(LINE, BODY)).toBe(`${LINE}\n${BODY}`);
    expect(withSchemaLine(null, BODY)).toBe(BODY);
    expect(withoutSchemaLine(`${LINE}\r\n${BODY}`)).toBe(BODY);
    expect(withoutSchemaLine(`\uFEFF${LINE}`)).toBe('');
  });
});

describe('hasYamlComments with a schema line', () => {
  it.each([false, true])('does not count it, also after the text was read: %s', (read) => {
    const only = `${LINE}\n${BODY}value: ${read}\n`;
    const more = `${LINE}\n${BODY}value: ${read} # mine\n`;
    if (read) [only, more].forEach((text) => readYaml(text));

    expect(hasYamlComments(only)).toBe(false);
    expect(hasYamlComments(more)).toBe(true);
    expect(hasYamlComments(`${LINE}\n${LINE}\n${BODY}`)).toBe(true);
  });
});
