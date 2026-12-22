import { type ClassDiagram, classDiagramKind, parseClassDiagram } from '@gravionlabs/cartouche-uml';
import { describe, expect, it } from 'vitest';
import sample from '../../../../docs/examples/order-domain.uml.yaml?raw';
import { alternativeText } from '../alternative';
import { describeClassDiagram } from './describe';

const aDiagram = (classes: number, relations: number, packages: number): ClassDiagram => ({
  ...classDiagramKind.create('A'),
  packages: Array.from({ length: packages }, (_, i) => ({ id: `p${i}`, name: 'P' })),
  classes: Array.from({ length: classes }, (_, i) => ({
    id: `c${i}`,
    name: 'C',
    attributes: [],
    methods: [],
  })),
  relations: Array.from({ length: relations }, (_, i) => ({
    id: `r${i}`,
    kind: 'association',
    from: 'c0',
    to: 'c0',
  })),
});

describe('describeClassDiagram', () => {
  it.each([
    [5, 4, 2, '5 classes and 4 relations in 2 packages.'],
    [1, 1, 1, '1 class and 1 relation in 1 package.'],
    [2, 0, 1, '2 classes in 1 package.'],
    [2, 3, 0, '2 classes and 3 relations.'],
    [0, 0, 2, '2 packages.'],
    [0, 0, 0, 'An empty class diagram.'],
  ])('says %i classes, %i relations and %i packages', (classes, relations, packages, said) => {
    expect(describeClassDiagram(aDiagram(classes, relations, packages))).toBe(said);
  });

  it('counts no relation to a missing class', () => {
    const diagram = aDiagram(1, 0, 0);
    const relations: ClassDiagram['relations'] = [
      { id: 'a', kind: 'association', from: 'c0', to: 'gone' },
      { id: 'b', kind: 'association', from: 'gone', to: 'c0' },
    ];
    expect(describeClassDiagram({ ...diagram, relations })).toBe('1 class.');
  });

  it('describes the sample', () => {
    const diagram = parseClassDiagram(sample);
    expect(describeClassDiagram(diagram)).toBe(
      `${diagram.classes.length} classes and ${diagram.relations.length} relations in ${diagram.packages.length} packages.`,
    );
  });
});

describe('alternativeText', () => {
  it('puts the description before the sentence, on one line', () => {
    expect(alternativeText({ description: ' Orders\n\nand\ttheir lines.\n' }, '1 class.')).toBe(
      'Orders and their lines. 1 class.',
    );
  });

  it('is the sentence without a description', () => {
    expect(alternativeText({}, '1 class.')).toBe('1 class.');
    expect(alternativeText({ description: '  \n' }, '1 class.')).toBe('1 class.');
  });
});
