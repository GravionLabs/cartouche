// The text alternative of a picture of a diagram, for those who cannot see it.

/** `1 class`, `2 classes`; nothing for none, so that the part can be left out. */
export const count = (n: number, one: string, many = `${one}s`): string =>
  n === 0 ? '' : `${n} ${n === 1 ? one : many}`;

/** `a, b and c`; empty for none. */
export const listed = (names: readonly string[]): string =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

/**
 * One sentence of what is there and, when there is something, what it is in: `5 classes and 4
 * relations in 2 packages.` Empty parts are left out; without any part it is `undefined`. Without
 * something to be in them, the containers are listed like the rest.
 */
export function sentence(parts: readonly string[], containers: string): string | undefined {
  const inner = parts.filter(Boolean).join(' and ');
  const all = [inner, containers].filter(Boolean).join(' in ');
  return all ? `${all}.` : undefined;
}

/** The description of the diagram, when there is one, and then the sentence, on one line. */
export function alternativeText(
  { description }: { readonly description?: string },
  sentence: string,
): string {
  return [description?.replace(/\s+/g, ' ').trim(), sentence].filter(Boolean).join(' ');
}
