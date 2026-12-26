import { isWritable } from './writable';

/** What `vscode.workspace.fs.isWritableFileSystem` says of some schemes. */
const fileSystems = (scheme: string) => ({ file: true, 'vscode-vfs': true, git: false })[scheme];

describe('isWritable', () => {
  it.each(['file', 'vscode-vfs', 'untitled'])('is true for %s', (scheme) => {
    expect(isWritable(scheme, fileSystems)).toBe(true);
  });

  it.each(['git', 'of-a-text-provider'])('is false for %s', (scheme) => {
    expect(isWritable(scheme, fileSystems)).toBe(false);
  });
});
