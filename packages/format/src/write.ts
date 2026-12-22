// Copied and adapted from Ariadne (https://github.com/GravionLabs/ariadne):
// packages/core/src/diagram-yaml.ts at commit 58d8016414153d1d95d87b334252690f5e75b6d6.

import { Document, Scalar, visit } from 'yaml';

/**
 * A document as text, the same bytes for the same value on every system (ADR 0002, rule 9): keys
 * in the order of the object, lists in their order, no line wrapped, one line break at the end.
 * A writer builds its objects with the keys in the order of the file and leaves out what is unset
 * with {@link omitUnset}.
 */
export function writeYaml(document: object): string {
  // An object used twice is written twice, never as an anchor and an alias.
  const yaml = new Document(document, { aliasDuplicateObjects: false });
  visit(yaml, {
    Scalar(_, scalar) {
      if (isBrokenAsBlock(scalar.value)) scalar.type = Scalar.QUOTE_DOUBLE;
    },
  });
  // A quoted text stays on one line, its line breaks escaped (rule 9: no line wrapped).
  return yaml.toString({ lineWidth: 0, doubleQuotedMinMultiLineLength: Number.MAX_SAFE_INTEGER });
}

/**
 * A document as JSON, the copy for exchange (ADR 0005): two spaces of indentation, a line break
 * after each line and at the end, strings escaped as `JSON.stringify` does. The order of the keys
 * and what is left out are those of the object, as for {@link writeYaml}.
 */
export function writeJson(document: object): string {
  return `${JSON.stringify(document, undefined, 2)}\n`;
}

/**
 * A text of only white space with a line break: as a block scalar, or folded over several lines, the
 * library may write it so that it reads back as another text.
 */
function isBrokenAsBlock(value: unknown): boolean {
  return typeof value === 'string' && value.includes('\n') && /^[ \t\r\n]*$/.test(value);
}

/**
 * The object without its unset and empty fields: `undefined`, `''`, `[]` and `{}`. `false` and `0`
 * stay. For the optional fields of a document; the order of the rest is kept.
 */
export function omitUnset<T extends object>(value: T): Partial<T> {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => !isEmpty(v))) as Partial<T>;
}

function isEmpty(value: unknown): boolean {
  if (value === undefined || value === '') return true;
  if (Array.isArray(value)) return value.length === 0;
  return typeof value === 'object' && value !== null && Object.keys(value).length === 0;
}
