import { DiagramFormatError } from '@gravionlabs/cartouche-format';
import { readFileSync } from 'node:fs';
import { baseName, exportChoices, type Rasterise } from './export-formats';
import { kindRegistry } from './kinds';

const sample = (name: string) =>
  readFileSync(new URL(`../../../samples/${name}.uml.yaml`, import.meta.url), 'utf8');

const rasterise: Rasterise = async (svg) => ({
  content: new TextEncoder().encode(svg.slice(0, 4)),
  reducedTo: 1,
});

describe('baseName', () => {
  it('takes the ending of a diagram off', () => {
    expect(baseName('/a/b/order.uml.yaml')).toBe('order');
    expect(baseName('order.v2.uml.yaml')).toBe('order.v2');
    expect(baseName('/a/shop.er.yaml')).toBe('shop');
    expect(baseName('/a/shop.c4.yaml')).toBe('shop');
    expect(baseName('/a/shop.mindmap.yaml')).toBe('shop');
    expect(baseName('/a/shop.flow.yaml')).toBe('shop');
  });
});

describe('exportChoices', () => {
  it.each(['observer', 'sign-in'])('offers the drawing and the exporters of %s', async (name) => {
    const choices = exportChoices(sample(name), name, kindRegistry, rasterise);

    expect(choices.map(({ label }) => label)).toEqual([
      'SVG',
      'PNG',
      'Mermaid',
      'PlantUML',
      'Markdown',
      'JSON',
    ]);
    const made = await Promise.all(choices.map((choice) => choice.make()));
    expect(made.flat().map(({ file }) => file.name)).toEqual(
      ['svg', 'png', 'mmd', 'puml', 'md', 'uml.json'].map((ending) => `${name}.${ending}`),
    );
    expect(made[0]![0]!.file.content).toMatch(/^<svg/);
    expect(made[1]![0]!.reducedTo).toBe(1);
  });

  it('offers those of an entity-relationship diagram', async () => {
    const text = readFileSync(
      new URL('../../../packages/er/src/testing/shop.er.yaml', import.meta.url),
      'utf8',
    );
    const made = await Promise.all(
      exportChoices(text, 'shop', kindRegistry, rasterise).map((choice) => choice.make()),
    );

    expect(made.flat().map(({ file }) => file.name)).toEqual(
      ['svg', 'png', 'mmd', 'puml', 'md', 'er.json'].map((ending) => `shop.${ending}`),
    );
  });

  it('offers those of a C4 diagram', async () => {
    const text = readFileSync(
      new URL('../../../testdata/c4-diagram/container.c4.yaml', import.meta.url),
      'utf8',
    );
    const made = await Promise.all(
      exportChoices(text, 'shop', kindRegistry, rasterise).map((choice) => choice.make()),
    );

    expect(made.flat().map(({ file }) => file.name)).toEqual(
      ['svg', 'png', 'mmd', 'puml', 'md', 'c4.json'].map((ending) => `shop.${ending}`),
    );
  });

  it('offers those of a mind map', async () => {
    const text = readFileSync(
      new URL('../../../testdata/mindmap/launch.mindmap.yaml', import.meta.url),
      'utf8',
    );
    const made = await Promise.all(
      exportChoices(text, 'shop', kindRegistry, rasterise).map((choice) => choice.make()),
    );

    expect(made.flat().map(({ file }) => file.name)).toEqual(
      ['svg', 'png', 'mmd', 'puml', 'md', 'mindmap.json'].map((ending) => `shop.${ending}`),
    );
  });

  it('offers those of a flowchart', async () => {
    const text = readFileSync(
      new URL('../../../testdata/flowchart/shapes.flow.yaml', import.meta.url),
      'utf8',
    );
    const made = await Promise.all(
      exportChoices(text, 'shop', kindRegistry, rasterise).map((choice) => choice.make()),
    );

    expect(made.flat().map(({ file }) => file.name)).toEqual(
      ['svg', 'png', 'mmd', 'puml', 'md', 'flow.json'].map((ending) => `shop.${ending}`),
    );
  });

  it('offers those of a data flow diagram', async () => {
    const text = readFileSync(
      new URL('../../../testdata/data-flow-diagram/shop.dfd.yaml', import.meta.url),
      'utf8',
    );
    const made = await Promise.all(
      exportChoices(text, 'shop', kindRegistry, rasterise).map((choice) => choice.make()),
    );

    expect(made.flat().map(({ file }) => file.name)).toEqual(
      ['svg', 'png', 'mmd', 'puml', 'md', 'dfd.json'].map((ending) => `shop.${ending}`),
    );
  });

  it('offers those of a state diagram', async () => {
    const text = readFileSync(
      new URL('../../../testdata/state-diagram/order.uml.yaml', import.meta.url),
      'utf8',
    );
    const made = await Promise.all(
      exportChoices(text, 'order', kindRegistry, rasterise).map((choice) => choice.make()),
    );

    expect(made.flat().map(({ file }) => file.name)).toEqual(
      ['svg', 'png', 'mmd', 'puml', 'md', 'uml.json'].map((ending) => `order.${ending}`),
    );
  });

  it('offers those of an activity diagram', async () => {
    const text = readFileSync(
      new URL('../../../testdata/activity-diagram/order.uml.yaml', import.meta.url),
      'utf8',
    );
    const made = await Promise.all(
      exportChoices(text, 'order', kindRegistry, rasterise).map((choice) => choice.make()),
    );

    expect(made.flat().map(({ file }) => file.name)).toEqual(
      ['svg', 'png', 'mmd', 'puml', 'md', 'uml.json'].map((ending) => `order.${ending}`),
    );
  });

  it('offers those of a component diagram', async () => {
    const text = readFileSync(
      new URL('../../../testdata/component-diagram/shop.uml.yaml', import.meta.url),
      'utf8',
    );
    const made = await Promise.all(
      exportChoices(text, 'shop', kindRegistry, rasterise).map((choice) => choice.make()),
    );

    expect(made.flat().map(({ file }) => file.name)).toEqual(
      ['svg', 'png', 'mmd', 'puml', 'md', 'uml.json'].map((ending) => `shop.${ending}`),
    );
  });

  it('offers those of a use case diagram', async () => {
    const text = readFileSync(
      new URL('../../../testdata/use-case-diagram/shop.uml.yaml', import.meta.url),
      'utf8',
    );
    const made = await Promise.all(
      exportChoices(text, 'shop', kindRegistry, rasterise).map((choice) => choice.make()),
    );

    expect(made.flat().map(({ file }) => file.name)).toEqual(
      ['svg', 'png', 'mmd', 'puml', 'md', 'uml.json'].map((ending) => `shop.${ending}`),
    );
  });

  it('offers those of a deployment diagram', async () => {
    const text = readFileSync(
      new URL('../../../testdata/deployment-diagram/shop.uml.yaml', import.meta.url),
      'utf8',
    );
    const made = await Promise.all(
      exportChoices(text, 'shop', kindRegistry, rasterise).map((choice) => choice.make()),
    );

    expect(made.flat().map(({ file }) => file.name)).toEqual(
      ['svg', 'png', 'mmd', 'puml', 'md', 'uml.json'].map((ending) => `shop.${ending}`),
    );
  });

  it('refuses a text that is not a diagram', () => {
    expect(() => exportChoices('kind: [', 'x', kindRegistry, rasterise)).toThrow(
      DiagramFormatError,
    );
  });
});
