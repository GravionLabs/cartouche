import { diagramPath } from './new-diagram';

vi.mock('vscode', () => ({}));

describe('diagramPath', () => {
  it.each([
    ['/w/a.uml.yaml', '/w/a.uml.yaml'],
    ['/w/a.UML.YAML', '/w/a.UML.YAML'],
    ['/w/a', '/w/a.uml.yaml'],
    ['/w/a.yaml', '/w/a.uml.yaml'],
    ['/w/a.uml', '/w/a.uml.yaml'],
    ['/w/a.er.yaml', '/w/a.uml.yaml'],
    ['/w/a.v2', '/w/a.v2.uml.yaml'],
  ])('turns %s of a UML diagram into %s', (chosen, path) => {
    expect(diagramPath(chosen, '.uml.yaml')).toBe(path);
  });

  it.each([
    ['/w/a', '/w/a.er.yaml'],
    ['/w/a.er', '/w/a.er.yaml'],
    ['/w/a.yml', '/w/a.er.yaml'],
    ['/w/a.uml.yaml', '/w/a.er.yaml'],
  ])('turns %s of an entity-relationship diagram into %s', (chosen, path) => {
    expect(diagramPath(chosen, '.er.yaml')).toBe(path);
  });
});
