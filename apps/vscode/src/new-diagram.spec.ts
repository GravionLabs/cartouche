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

  it.each([
    ['/w/a', '/w/a.c4.yaml'],
    ['/w/a.c4', '/w/a.c4.yaml'],
    ['/w/a.c4.yaml', '/w/a.c4.yaml'],
    ['/w/a.er.yaml', '/w/a.c4.yaml'],
  ])('turns %s of a C4 diagram into %s', (chosen, path) => {
    expect(diagramPath(chosen, '.c4.yaml')).toBe(path);
  });

  it('replaces the ending of a C4 diagram', () => {
    expect(diagramPath('/w/a.c4.yaml', '.uml.yaml')).toBe('/w/a.uml.yaml');
  });

  it.each([
    ['/w/a', '/w/a.mindmap.yaml'],
    ['/w/a.mindmap', '/w/a.mindmap.yaml'],
    ['/w/a.mindmap.yaml', '/w/a.mindmap.yaml'],
    ['/w/a.c4.yaml', '/w/a.mindmap.yaml'],
  ])('turns %s of a mind map into %s', (chosen, path) => {
    expect(diagramPath(chosen, '.mindmap.yaml')).toBe(path);
  });

  it.each([
    ['/w/a', '/w/a.flow.yaml'],
    ['/w/a.flow', '/w/a.flow.yaml'],
    ['/w/a.flow.yaml', '/w/a.flow.yaml'],
    ['/w/a.c4.yaml', '/w/a.flow.yaml'],
  ])('turns %s of a flowchart into %s', (chosen, path) => {
    expect(diagramPath(chosen, '.flow.yaml')).toBe(path);
  });

  it.each([
    ['/w/a', '/w/a.dfd.yaml'],
    ['/w/a.dfd', '/w/a.dfd.yaml'],
    ['/w/a.dfd.yaml', '/w/a.dfd.yaml'],
    ['/w/a.flow.yaml', '/w/a.dfd.yaml'],
  ])('turns %s of a data flow diagram into %s', (chosen, path) => {
    expect(diagramPath(chosen, '.dfd.yaml')).toBe(path);
  });

  it('replaces the ending of a flowchart', () => {
    expect(diagramPath('/w/a.flow.yaml', '.uml.yaml')).toBe('/w/a.uml.yaml');
  });

  it('replaces the ending of a mind map', () => {
    expect(diagramPath('/w/a.mindmap.yaml', '.uml.yaml')).toBe('/w/a.uml.yaml');
  });
});
