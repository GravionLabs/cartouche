/**
 * Why `name`, as the user typed it, is no name for a file in a folder, or `null`. A host checks the
 * whole name again, with its ending.
 */
export function fileNameProblem(name: string): string | null {
  if (name.trim() === '') return 'Give the file a name.';
  if (name === '.' || name === '..') return `"${name}" is no file name.`;
  if (/[/\\\0]/.test(name)) return 'A file name cannot hold "/" or "\\".';
  if (name.startsWith('.')) return 'A file name cannot start with a dot, which hides the file.';
  return null;
}

/**
 * The ending of `name` that one of the `patterns` (as `DiagramKind.filePatterns`) has, without
 * regard to case, as `name` spells it; the longest one, or empty.
 */
export function fileEnding(name: string, patterns: readonly string[]): string {
  const lower = name.toLowerCase();
  const length = patterns
    .map((pattern) => pattern.replace(/^\*/, '').toLowerCase())
    .filter((ending) => lower.endsWith(ending))
    .reduce((longest, ending) => Math.max(longest, ending.length), 0);
  return name.slice(name.length - length);
}

/** `typed` with `ending`, which is not added a second time. */
export function withEnding(typed: string, ending: string): string {
  const has = typed.toLowerCase().endsWith(ending.toLowerCase());
  return `${has ? typed.slice(0, -ending.length) : typed}${ending}`;
}
