// The events of a transition typed as one line, `trigger [guard] / action`, every part optional. It
// is what `transitionText` writes.

export type TransitionLine =
  /** All three parts; one that the line leaves out is `undefined`. */
  | {
      readonly parts: {
        readonly trigger: string | undefined;
        readonly guard: string | undefined;
        readonly action: string | undefined;
      };
    }
  /** Why the line cannot be read. */
  | { readonly error: string };

/**
 * The parts of a line. The guard is what the first `[` outside of other brackets holds, the action
 * all that follows the first `/` outside of brackets, so that both may have brackets and slashes of
 * their own.
 */
export function parseTransitionLine(line: string): TransitionLine {
  let depth = 0;
  let at = 0;
  // The trigger ends at the guard or at the action.
  for (; at < line.length; at++) {
    const char = line[at]!;
    if (depth === 0 && (char === '[' || char === '/')) break;
    if ('([{'.includes(char)) depth++;
    else if (')]}'.includes(char)) {
      if (char === ']' && depth === 0) return { error: 'A "[" before the guard is missing.' };
      depth = Math.max(0, depth - 1);
    }
  }
  const trigger = line.slice(0, at).trim() || undefined;
  let rest = line.slice(at);

  let guard: string | undefined;
  if (rest.startsWith('[')) {
    const end = closing(rest);
    if (end < 0) return { error: 'The "]" after the guard is missing.' };
    guard = rest.slice(1, end).trim();
    if (!guard) return { error: 'The guard between "[" and "]" is missing.' };
    rest = rest.slice(end + 1).trim();
    if (rest && !rest.startsWith('/')) {
      return { error: 'Only "/" and the action can follow the guard.' };
    }
  }

  let action: string | undefined;
  if (rest) {
    action = rest.slice(1).trim();
    if (!action) return { error: 'The action after "/" is missing.' };
  }
  return { parts: { trigger, guard, action } };
}

/** Where the bracket that the text starts with is closed; -1 when it is not. */
function closing(text: string): number {
  let depth = 0;
  for (let at = 0; at < text.length; at++) {
    if (text[at] === '[') depth++;
    else if (text[at] === ']' && --depth === 0) return at;
  }
  return -1;
}
