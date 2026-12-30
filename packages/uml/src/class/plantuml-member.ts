// A member of a class in PlantUML text: a line of a body, or what follows `Class :`.

import type { Cursor } from '@gravionlabs/cartouche-drawing/mermaid-source';
import { decodePlantUml } from '@gravionlabs/cartouche-drawing/plantuml-source';
import { type Visibility, VISIBILITIES } from './model';
import type { Draft } from './plantuml-model';

const MODIFIER = /\{(static|abstract|field|method)\}[ \t]*/y;

/** A line that begins and ends with the same mark, with or without a title. */
const SEPARATOR = /^(--|\.\.|==|__)(?:.*\1)?$/;

/** Adds the member at the cursor to the class; false when the line only separates members. */
export function readMember(draft: Draft, cursor: Cursor): boolean {
  const start = cursor.at;
  if (SEPARATOR.test(cursor.text.slice(start).trimEnd())) return false;
  const marks = new Set<string>();
  let visibility: Visibility | undefined;
  while (true) {
    const mark = cursor.match(MODIFIER)?.[1];
    if (mark) marks.add(mark);
    else {
      const sign = visibility ? undefined : VISIBILITIES.find((v) => cursor.take(v));
      if (!sign) break;
      visibility = sign;
      cursor.space();
    }
  }
  if (cursor.text[cursor.at] === '{') cursor.fail('This mark of a member is not read');
  const rest = cursor.rest();
  const open = rest.indexOf('(');
  const flags = {
    visibility: visibility ?? '+',
    ...(marks.has('static') && { static: true }),
  };
  if (marks.has('method') || (!marks.has('field') && open >= 0)) {
    let name = rest;
    let params = '';
    let returns = '';
    if (open >= 0) {
      const close = closing(rest, open);
      if (close === undefined) cursor.fail('The ")" of the parameters is missing', start);
      name = rest.slice(0, open);
      params = rest.slice(open + 1, close);
      returns = rest.slice(close + 1).trim();
    } else if (rest.includes(':')) {
      name = rest.slice(0, rest.indexOf(':'));
      returns = rest.slice(rest.indexOf(':'));
    }
    if (returns.startsWith(':')) returns = returns.slice(1);
    draft.methods.push({
      ...flags,
      ...(marks.has('abstract') && { abstract: true }),
      name: decodePlantUml(name) || cursor.fail('The member has no name', start),
      params: decodePlantUml(params),
      returns: decodePlantUml(returns),
    });
    return true;
  }
  const colon = rest.indexOf(':');
  const attribute = {
    ...flags,
    name:
      decodePlantUml(colon < 0 ? rest : rest.slice(0, colon)) ||
      cursor.fail('The member has no name', start),
    type: colon < 0 ? '' : decodePlantUml(rest.slice(colon + 1)),
  };
  if (!visibility && colon < 0 && !marks.has('static') && !marks.has('abstract')) {
    draft.bare.add(attribute);
  }
  draft.attributes.push(attribute);
  return true;
}

/** Where the `(` at `open` is closed. */
function closing(text: string, open: number): number | undefined {
  let depth = 0;
  for (let at = open; at < text.length; at++) {
    if (text[at] === '(') depth++;
    else if (text[at] === ')' && --depth === 0) return at;
  }
  return undefined;
}
