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
  });
});

describe('exportChoices', () => {
  it.each(['observer', 'sign-in'])('offers the drawing and the exporters of %s', async (name) => {
    const choices = exportChoices(sample(name), name, kindRegistry, rasterise);

    expect(choices.map(({ label }) => label)).toEqual([
      'SVG',
      'PNG',
      'Mermaid',
      'Markdown',
      'JSON',
    ]);
    const made = await Promise.all(choices.map((choice) => choice.make()));
    expect(made.flat().map(({ file }) => file.name)).toEqual(
      ['svg', 'png', 'mmd', 'md', 'uml.json'].map((ending) => `${name}.${ending}`),
    );
    expect(made[0]![0]!.file.content).toMatch(/^<svg/);
    expect(made[1]![0]!.reducedTo).toBe(1);
  });

  it('refuses a text that is not a diagram', () => {
    expect(() => exportChoices('kind: [', 'x', kindRegistry, rasterise)).toThrow(
      DiagramFormatError,
    );
  });
});
