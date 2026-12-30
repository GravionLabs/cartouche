import { describe, expect, it } from 'vitest';
import {
  type ClassDiagram,
  classDiagramKind,
  parseClassDiagram,
  serializeClassDiagram,
} from '@gravionlabs/cartouche-uml';
import sample from '../../../../docs/examples/order-domain.uml.yaml?raw';

describe('serializeClassDiagram', () => {
  it('writes the sample back byte for byte', () => {
    expect(serializeClassDiagram(parseClassDiagram(sample))).toBe(sample);
  });

  it('writes a new diagram with the head only', () => {
    expect(serializeClassDiagram(classDiagramKind.create('New'))).toBe(
      'kind: class-diagram\nversion: 1\nname: New\n',
    );
  });

  it('orders the keys, whatever the order in the model', () => {
    const diagram: ClassDiagram = {
      relations: [{ to: 'c', from: 'c', kind: 'association', id: 'r' }],
      classes: [{ methods: [], attributes: [], name: 'C', id: 'c' }],
      packages: [],
      name: 'A',
      version: 1,
      kind: 'class-diagram',
    };
    expect(serializeClassDiagram(diagram)).toBe(
      'kind: class-diagram\nversion: 1\nname: A\nclasses:\n  - id: c\n    name: C\n' +
        'relations:\n  - id: r\n    kind: association\n    from: c\n    to: c\n',
    );
  });

  it('rounds positions and sizes and leaves out what is empty', () => {
    const text = serializeClassDiagram({
      ...classDiagramKind.create('A'),
      description: '',
      packages: [
        {
          id: 'p',
          name: 'P',
          position: { x: -0.4, y: 1.5 },
          size: { width: 10.4, height: 0 },
        },
      ],
      classes: [{ id: 'c', name: 'C', abstract: false, attributes: [], methods: [], notes: [] }],
    });
    expect(text).toContain('x: 0\n      y: 2\n');
    expect(text).toContain('width: 10\n      height: 0\n');
    expect(text).not.toMatch(/description|abstract|notes|attributes/);
  });

  it.each([
    'true',
    'null',
    '1.0',
    '- item',
    '# comment',
    'a: b',
    ' spaced ',
    'it\'s "quoted"',
    'two\nlines',
    'ends with a break\n',
    ' \n',
    '  \n',
    ' \n\n',
    '\n \n',
    ' \t\n',
    ' \n\n'.repeat(12),
    '\n  indented\n\n',
    'trailing space \nnext',
    'tab\there',
    'carriage\r\nreturn',
    '\u0000\u0007\u0085\u2028\uFEFF',
    '*alias &anchor !tag',
    'é 😀',
    'long '.repeat(100),
  ])('keeps the text %j', (text) => {
    const diagram: ClassDiagram = {
      ...classDiagramKind.create(text),
      description: text,
      classes: [
        {
          id: text,
          name: text,
          attributes: [{ visibility: '#', name: text, type: text }],
          methods: [{ visibility: '~', name: text, params: text, returns: text }],
          notes: [text],
        },
      ],
    };
    const written = serializeClassDiagram(diagram);
    expect(parseClassDiagram(written)).toStrictEqual(diagram);
    expect(serializeClassDiagram(parseClassDiagram(written))).toBe(written);
  });
});

describe('navigable', () => {
  it.each(['to', 'from', 'both'])('writes %s after `to` and reads it back', (navigable) => {
    const text =
      'kind: class-diagram\nversion: 1\nname: A\nrelations:\n  - id: r\n    kind: association\n' +
      `    from: a\n    to: b\n    navigable: ${navigable}\n    label: x\n`;
    expect(serializeClassDiagram(parseClassDiagram(text))).toBe(text);
  });
});

describe('bends', () => {
  const head =
    'kind: class-diagram\nversion: 1\nname: A\nrelations:\n  - id: r\n    kind: association\n';

  it.each(['b', 'a'])('writes them after the multiplicity and reads them back, to %s', (to) => {
    const text =
      `${head}    from: a\n    to: ${to}\n    multiplicity:\n      to: "1"\n` +
      '    bends:\n      - x: 420\n        y: 180\n      - x: 420\n        y: -40\n';
    expect(serializeClassDiagram(parseClassDiagram(text))).toBe(text);
  });

  it('rounds them and leaves out an empty list', () => {
    const written = (bends: { x: number; y: number }[]) =>
      serializeClassDiagram({
        ...classDiagramKind.create('A'),
        relations: [{ id: 'r', kind: 'association', from: 'a', to: 'b', bends }],
      });
    const plain = `${head}    from: a\n    to: b\n`;
    expect(written([{ x: 1.5, y: -0.4 }])).toBe(`${plain}    bends:\n      - x: 2\n        y: 0\n`);
    expect(written([])).toBe(plain);
  });
});
