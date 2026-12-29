// The marks of emphasis in the texts of Mermaid's mind maps, which Mermaid draws as Markdown. They
// are paired as CommonMark says (https://spec.commonmark.org/0.31.2/#emphasis-and-strong-emphasis),
// so that `snake_case`, `2 * 3` and `a*.ts b*.js` keep their characters.

/** What holds no marks: an escaped character, code and an entity code. No branch backtracks. */
const OPAQUE = /\\[\\*_`]|`[^`]+`|#\w+;/g;
const PUNCTUATION = /[\p{P}\p{S}]/u;

/** A run of `*` or `_` that can open emphasis. */
interface Opener {
  readonly at: number;
  readonly char: string;
  readonly size: number;
  readonly closes: boolean;
  /** How many of its characters are not paired yet. */
  left: number;
}

/** The text without the marks of emphasis; its entity codes must not be decoded yet. */
export function withoutEmphasis(value: string): string {
  // The same length, so that the positions fit. To Mermaid an entity code starts and ends with a letter.
  const source = value.replace(OPAQUE, (found) =>
    (found.startsWith('#') ? 'x' : '.').repeat(found.length),
  );
  const openers: Opener[] = [];
  /** Per kind of closing run, where the openers start that it was not compared with: linear time. */
  const floors = new Map<string, number>();
  const marks: { readonly from: number; readonly to: number }[] = [];
  for (const { 0: run, index } of source.matchAll(/\*+|_+/g)) {
    const char = run[0]!;
    const size = run.length;
    const { opens, closes } = flanks(source, index, size);
    let from = index;
    let left = size;
    if (closes) {
      const kind = `${char}${opens}${size % 3}`;
      const floor = floors.get(kind) ?? 0;
      let i = openers.length - 1;
      while (left > 0 && i >= 0 && openers[i]!.at >= floor) {
        const opener = openers[i]!;
        const odd = (opener.closes || opens) && (opener.size + size) % 3 === 0 && size % 3 !== 0;
        if (opener.char !== char || odd) {
          i -= 1;
          continue;
        }
        const used = Math.min(opener.left, left, 2);
        opener.left -= used;
        const start = opener.at + opener.left;
        marks.push({ from: start, to: start + used }, { from, to: from + used });
        from += used;
        left -= used;
        // What was opened in between stays text.
        openers.length = opener.left > 0 ? i + 1 : i;
        i = openers.length - 1;
      }
      if (left > 0) floors.set(kind, index);
    }
    if (opens && left > 0) openers.push({ at: from, char, size, closes, left });
  }
  marks.sort((a, b) => a.from - b.from);
  const kept: string[] = [];
  let at = 0;
  for (const { from, to } of marks) {
    kept.push(value.slice(at, from));
    at = to;
  }
  kept.push(value.slice(at));
  return kept.join('');
}

/** Whether the run can open and close emphasis, by the characters around it. */
function flanks(source: string, index: number, size: number): { opens: boolean; closes: boolean } {
  const before = Array.from(source.slice(Math.max(0, index - 2), index)).at(-1) ?? ' ';
  const after = Array.from(source.slice(index + size, index + size + 2))[0] ?? ' ';
  const [spaceBefore, spaceAfter] = [/\s/.test(before), /\s/.test(after)];
  const [signBefore, signAfter] = [PUNCTUATION.test(before), PUNCTUATION.test(after)];
  const start = !spaceAfter && (!signAfter || spaceBefore || signBefore);
  const end = !spaceBefore && (!signBefore || spaceAfter || signAfter);
  if (source[index] === '*') return { opens: start, closes: end };
  // `snake_case` is a word, not emphasis.
  return { opens: start && (!end || signBefore), closes: end && (!start || signAfter) };
}
