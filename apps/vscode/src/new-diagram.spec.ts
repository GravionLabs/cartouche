import { diagramPath } from './new-diagram';

vi.mock('vscode', () => ({}));

describe('diagramPath', () => {
  it.each([
    ['/w/a.uml.yaml', '/w/a.uml.yaml'],
    ['/w/a.UML.YAML', '/w/a.UML.YAML'],
    ['/w/a', '/w/a.uml.yaml'],
    ['/w/a.yaml', '/w/a.uml.yaml'],
    ['/w/a.uml', '/w/a.uml.yaml'],
    ['/w/a.v2', '/w/a.v2.uml.yaml'],
  ])('turns %s into %s', (chosen, path) => {
    expect(diagramPath(chosen)).toBe(path);
  });
});
