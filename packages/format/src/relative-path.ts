/** A scheme, which a drive letter looks like too, or a leading slash or backslash. */
const NOT_RELATIVE = /^(?:[a-z][a-z0-9+.-]*:|[/\\])/i;

/** Whether a path in a diagram is relative: no absolute path, drive, network share or URL. */
export function isRelativePath(path: string): boolean {
  return !NOT_RELATIVE.test(path);
}
