import {
  addValue,
  changeClass,
  changeValue,
  classDiagramKind,
  diffClassDiagrams,
  moveValue,
  parseClassDiagram,
  readClassDiagramMermaid,
  removeValue,
  renderClassDiagramMarkdown,
  renderClassDiagramMermaid,
  renderClassDiagramSvg,
  serializeClassDiagram,
  validateClassDiagram,
  type ClassDiagram,
} from '@gravionlabs/cartouche-uml';
import { describe, expect, it } from 'vitest';
import { describeClassDiagram } from './describe';
import { classCompartments, classSize } from './size';

const TEXT = `kind: class-diagram
version: 1
name: Orders
classes:
  - id: status
    name: Status
    stereotype: enumeration
    abstract: true
    values:
      - PAID
      - OPEN
    attributes:
      - visibility: +
        name: label
`;

const diagram = parseClassDiagram(TEXT);
const status = (d: ClassDiagram) => d.classes[0]!;
const withClass = (changes: object): ClassDiagram => ({
  ...diagram,
  classes: [{ ...status(diagram), ...changes }],
});

describe('the values of an enumeration', () => {
  it('are read and written in their place, in the order of the file', () => {
    expect(status(diagram).values).toEqual(['PAID', 'OPEN']);
    expect(serializeClassDiagram(diagram)).toBe(TEXT);
  });

  it('are left out when there are none', () => {
    const empty = parseClassDiagram(
      'kind: class-diagram\nversion: 1\nname: A\nclasses: [{id: c, name: C, values: []}]\n',
    );
    expect(status(empty)).not.toHaveProperty('values');
    expect(serializeClassDiagram(withClass({ values: [] }))).not.toContain('values');
  });

  it('may not be empty', () => {
    expect(() => parseClassDiagram(TEXT.replace('- PAID', "- ''"))).toThrow(/values\[0\]/);
  });

  it('are a part below the name, without a visibility', () => {
    expect(classCompartments(status(diagram))[1]).toEqual({
      part: 'values',
      texts: ['PAID', 'OPEN'],
    });
    const without = { ...status(diagram), values: undefined };
    expect(classSize(status(diagram)).height).toBeGreaterThan(classSize(without as never).height);
    const svg = renderClassDiagramSvg(diagram);
    expect(svg).toMatch(/>PAID<.*>OPEN<.*>\+ label</);
  });

  it('are in the text alternative, Markdown and the JSON form', async () => {
    expect(describeClassDiagram(diagram)).toBe('1 class. Status has the values PAID, OPEN.');
    const markdown = renderClassDiagramMarkdown(diagram, { baseName: 'a' });
    expect(markdown).toContain('| Stereotype | Values |');
    expect(markdown).toContain('| enumeration | PAID<br>OPEN |');
    expect(
      renderClassDiagramMarkdown(withClass({ values: undefined }), { baseName: 'a' }),
    ).not.toContain('Values');
    const json = classDiagramKind.exporters.find(({ id }) => id === 'json')!;
    const [file] = await json.export(diagram, { baseName: 'a' });
    expect(JSON.parse(file!.content as string).classes[0].values).toEqual(['PAID', 'OPEN']);
  });

  it('are members without a visibility in Mermaid, and are read back', () => {
    const values = ['PAID', '+1', '-x', '#', '~y', 'two words', 'a: b', 'f()', 'x = 1', 's*'];
    const original = withClass({ values });
    const text = renderClassDiagramMermaid(original);
    expect(text).toContain('    PAID\n');
    const { model, notes } = readClassDiagramMermaid(text);
    expect(notes).toEqual([]);
    expect(status(model).values).toEqual(values);
    expect(status(model).attributes).toEqual(status(original).attributes);
    expect(model.description).toBeUndefined();
  });

  it('are what a bare member of a Mermaid enumeration is', () => {
    const { model } = readClassDiagramMermaid(
      'classDiagram\nclass Color {\n  RED\n  GREEN\n  +name : String\n  int code\n  <<enumeration>>\n}\nclass Other {\n  RED\n}\n',
    );
    const [color, other] = model.classes;
    expect(color!.values).toEqual(['RED', 'GREEN']);
    expect(color!.attributes.map((a) => a.name)).toEqual(['name', 'code']);
    expect(other).not.toHaveProperty('values');
  });

  it('are warned about when one appears twice', () => {
    expect(validateClassDiagram(diagram)).toEqual([]);
    expect(validateClassDiagram(withClass({ values: ['A', 'B', 'A'] }))).toMatchObject([
      { severity: 'warning', code: 'duplicate-value', path: ['classes', 0, 'values', 2] },
    ]);
  });

  it.each(['enumeration', 'enum'])('are fine with the stereotype %s', (stereotype) => {
    expect(validateClassDiagram(withClass({ stereotype }))).toEqual([]);
  });

  it.each(['entity', undefined])('are warned about with the stereotype %s', (stereotype) => {
    expect(validateClassDiagram(withClass({ stereotype }))).toMatchObject([
      { severity: 'warning', code: 'values-without-enumeration', path: ['classes', 0, 'values'] },
    ]);
  });

  it('are added, changed, moved and removed', () => {
    const values = (d: ClassDiagram) => status(d).values;
    expect(values(addValue(diagram, 'status', 'SENT'))).toEqual(['PAID', 'OPEN', 'SENT']);
    expect(values(changeValue(diagram, 'status', 1, 'NEW'))).toEqual(['PAID', 'NEW']);
    expect(values(moveValue(diagram, 'status', 1, 0))).toEqual(['OPEN', 'PAID']);
    expect(values(removeValue(diagram, 'status', 0))).toEqual(['OPEN']);
    const none = removeValue(removeValue(diagram, 'status', 0), 'status', 0);
    expect(status(none)).not.toHaveProperty('values');
    expect(values(changeClass(diagram, 'status', { values: ['', 'X'] }))).toEqual(['X']);
  });

  it('stay as they are when a change changes nothing', () => {
    expect(addValue(diagram, 'status', '')).toBe(diagram);
    expect(addValue(diagram, 'nothing', 'A')).toBe(diagram);
    expect(changeValue(diagram, 'status', 0, '')).toBe(diagram);
    expect(changeValue(diagram, 'status', 0, 'PAID')).toBe(diagram);
    expect(moveValue(diagram, 'status', 0, -1)).toBe(diagram);
    expect(moveValue(diagram, 'status', 1, 2)).toBe(diagram);
    expect(removeValue(diagram, 'status', 5)).toBe(diagram);
  });

  it('are part of what differs', () => {
    const changes = diffClassDiagrams(diagram, moveValue(diagram, 'status', 1, 0)).changes;
    expect(JSON.stringify(changes)).toContain('values');
  });
});
