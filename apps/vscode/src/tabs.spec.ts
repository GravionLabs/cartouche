import { onDisk } from './tabs';

const vscode = vi.hoisted(() => {
  class Uri {
    constructor(
      readonly scheme: string,
      readonly path: string,
    ) {}
    with({ scheme }: { scheme: string }) {
      return new Uri(scheme, this.path);
    }
  }
  const folders: { uri: Uri }[] = [];
  return { Uri, folders, api: { Uri, workspace: { workspaceFolders: folders } } };
});
vi.mock('vscode', () => vscode.api);

afterEach(() => void vscode.folders.splice(0));

describe('onDisk', () => {
  const at = (scheme: string) => new vscode.Uri(scheme, '/shop/shop.uml.yaml') as never;

  it('keeps the address of a file', () => {
    expect(onDisk(at('file'))).toEqual(at('file'));
  });

  it('gives an untitled document the scheme of the workspace', () => {
    vscode.folders.push({ uri: new vscode.Uri('memfs', '/shop') });
    expect(onDisk(at('untitled'))).toEqual(at('memfs'));
  });

  it('takes the disk without a workspace', () => {
    expect(onDisk(at('untitled'))).toEqual(at('file'));
  });
});
