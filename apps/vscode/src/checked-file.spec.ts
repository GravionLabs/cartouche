import { isCheckedFile } from './checked-file';

describe('isCheckedFile', () => {
  it.each(['file', 'vscode-vfs', 'vscode-test-web'])(
    'is true for %s inside the workspace',
    (scheme) => {
      expect(isCheckedFile(scheme, '/repo/a.uml.yaml', true)).toBe(true);
    },
  );

  it.each(['file', 'untitled'])('is true for %s outside the workspace', (scheme) => {
    expect(isCheckedFile(scheme, '/a.er.json', false)).toBe(true);
  });

  it.each(['git', 'vscode-vfs'])('is false for %s outside the workspace', (scheme) => {
    expect(isCheckedFile(scheme, '/repo/a.uml.yaml', false)).toBe(false);
  });

  it.each(['/repo/a.yaml', '/repo/a.uml.yaml.bak', '/repo', ''])(
    'is false for "%s", which is no diagram file',
    (path) => {
      expect(isCheckedFile('file', path, true)).toBe(false);
    },
  );
});
