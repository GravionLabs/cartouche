/**
 * Whether VS Code can write the document at an address of this scheme. `isWritableFileSystem` says
 * `false` for a read-only file system, such as the old side of a change in Source Control, and
 * `undefined` for a scheme without a file system, whose text only its provider changes. An untitled
 * document has none either, and is written when it is saved.
 */
export function isWritable(
  scheme: string,
  isWritableFileSystem: (scheme: string) => boolean | undefined,
): boolean {
  return scheme === 'untitled' || isWritableFileSystem(scheme) === true;
}
