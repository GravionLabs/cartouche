import { readFileSync } from 'node:fs';
import { kindRegistry } from './kinds';
import { checkDiagramText } from './yaml-diagnostics';

const sample = (name: string) =>
  readFileSync(new URL(`../../../samples/${name}.uml.yaml`, import.meta.url), 'utf8');

const check = (text: string) => checkDiagramText(text, kindRegistry).problems;

const CLASSES = `kind: class-diagram
version: 1
name: Shop
classes:
  - id: order
    name: Order
relations:
  - id: places
    kind: association
    from: order
    to: customer
`;

describe('checkDiagramText', () => {
  it('has nothing to say about the samples', () => {
    for (const name of ['observer', 'sign-in']) expect(check(sample(name))).toEqual([]);
  });

  it('places a finding of the kind at the value it is about', () => {
    expect(check(CLASSES)).toMatchObject([
      {
        severity: 'error',
        code: 'unknown-class',
        range: { line: 10, character: 8, endLine: 10, endCharacter: 16 },
      },
    ]);
  });

  it('checks an entity-relationship diagram', () => {
    const text =
      'kind: er-diagram\nversion: 1\nname: Shop\nentities:\n  - id: a\n    name: Order\n' +
      '    attributes:\n      - { name: id, key: true }\n';
    const lost = `${text}relationships:\n  - { id: r, from: a, to: nobody, cardinality: { from: one, to: many } }\n`;

    expect(check(text)).toEqual([]);
    expect(check(lost)).toMatchObject([{ severity: 'error', range: { line: 9 } }]);
  });

  it('checks a C4 diagram', () => {
    const text =
      'kind: c4-diagram\nversion: 1\nname: Shop\nelements:\n  - id: a\n    name: Order\n' +
      'relations:\n  - id: r\n    from: a\n    to: missing\n';

    expect(check(text)).toContainEqual(
      expect.objectContaining({
        severity: 'error',
        range: expect.objectContaining({ line: 9 }),
      }),
    );
    for (const name of ['context', 'container']) {
      const url = new URL(`../../../testdata/c4-diagram/${name}.c4.yaml`, import.meta.url);
      expect(check(readFileSync(url, 'utf8'))).toEqual([]);
    }
  });

  it('checks a mind map', () => {
    const text =
      'kind: mindmap\nversion: 1\nname: Plan\nroot:\n  id: a\n  text: Plan\n  children:\n' +
      '    - id: b\n      text: Docs\n    - id: c\n      text: Docs\n';

    expect(check(text)).toContainEqual(
      expect.objectContaining({
        severity: 'warning',
        range: expect.objectContaining({ line: 10 }),
      }),
    );
    const url = new URL('../../../testdata/mindmap/launch.mindmap.yaml', import.meta.url);
    expect(check(readFileSync(url, 'utf8'))).toEqual([]);
  });

  it('checks a flowchart', () => {
    const url = new URL('../../../testdata/flowchart/shapes.flow.yaml', import.meta.url);
    const text = readFileSync(url, 'utf8');
    expect(check(text).filter(({ severity }) => severity === 'error')).toEqual([]);

    const lost = `${text}  - { id: lost, from: done, to: nowhere }\n`;
    expect(check(lost)).toContainEqual(expect.objectContaining({ severity: 'error' }));
  });

  it('checks a data flow diagram', () => {
    const url = new URL('../../../testdata/data-flow-diagram/shop.dfd.yaml', import.meta.url);
    const text = readFileSync(url, 'utf8');
    expect(check(text).filter(({ severity }) => severity === 'error')).toEqual([]);

    const lost = `${text}  - { id: lost, from: web, to: nowhere }\n`;
    expect(check(lost)).toContainEqual(expect.objectContaining({ severity: 'error' }));
  });

  it('checks a state diagram', () => {
    const text = readFileSync(
      new URL('../../../testdata/state-diagram/order.uml.yaml', import.meta.url),
      'utf8',
    );
    const lost = `${text}  - { id: lost, from: paid, to: nowhere }\n`;

    expect(check(text)).toMatchObject([{ severity: 'warning', code: 'missing-initial-state' }]);
    expect(check(lost)).toContainEqual(expect.objectContaining({ severity: 'error' }));
  });

  it('checks an activity diagram', () => {
    const text = readFileSync(
      new URL('../../../testdata/activity-diagram/order.uml.yaml', import.meta.url),
      'utf8',
    );
    const lost = `${text}  - { id: lost, from: pack, to: nowhere }\n`;

    expect(check(text)).toEqual([]);
    expect(check(lost)).toContainEqual(expect.objectContaining({ severity: 'error' }));
  });

  it('checks a component diagram', () => {
    const text = readFileSync(
      new URL('../../../testdata/component-diagram/shop.uml.yaml', import.meta.url),
      'utf8',
    );
    const lost = `${text}  - { id: lost, kind: depends-on, from: cart, to: nowhere }\n`;

    expect(check(text)).toEqual([]);
    expect(check(lost)).toContainEqual(expect.objectContaining({ severity: 'error' }));
  });

  it('checks a use case diagram', () => {
    const text = readFileSync(
      new URL('../../../testdata/use-case-diagram/shop.uml.yaml', import.meta.url),
      'utf8',
    );
    const lost = `${text}  - { id: lost, kind: include, from: order, to: nowhere }\n`;

    // The fixture has a use case without a relation, which is only a warning.
    expect(check(text)).toEqual([
      expect.objectContaining({ code: 'unused-use-case', severity: 'warning' }),
    ]);
    expect(check(lost)).toContainEqual(expect.objectContaining({ severity: 'error' }));
  });

  it('checks a deployment diagram', () => {
    const text = readFileSync(
      new URL('../../../testdata/deployment-diagram/shop.uml.yaml', import.meta.url),
      'utf8',
    );
    const lost = `${text}  - { id: lost, kind: depends-on, from: orders, to: nowhere }\n`;

    expect(check(text)).toEqual([]);
    expect(check(lost)).toContainEqual(expect.objectContaining({ severity: 'error' }));
  });

  it('places a syntax error in its line', () => {
    const [problem, ...rest] = check('kind: class-diagram\nversion: 1\nname: [\n');

    expect(rest).toEqual([]);
    expect(problem).toMatchObject({ severity: 'error', code: 'format' });
    expect(problem!.range.line).toBeGreaterThanOrEqual(2);
  });

  it('places what the reader rejects at the value', () => {
    const [problem] = check('kind: class-diagram\nversion: 1\nname: Shop\nclasses: nothing\n');

    expect(problem).toMatchObject({ code: 'format', range: { line: 3, character: 9 } });
    expect(problem!.range.endCharacter).toBe(16);
  });

  it('names the known kinds for an unknown one', () => {
    const [problem] = check('kind: flow-chart\n');

    expect(problem!.message).toContain(
      'class-diagram, sequence-diagram, er-diagram, state-diagram, activity-diagram, component-diagram, use-case-diagram, deployment-diagram',
    );
    expect(problem!.range.line).toBe(0);
  });

  it('reports an empty text', () => {
    expect(check('')).toMatchObject([{ code: 'format', range: { line: 0, character: 0 } }]);
  });
});
