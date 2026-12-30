import { describe, expect, it } from 'vitest';
import { type ErDiagram, erDiagramKind, parseErDiagram } from '@gravionlabs/cartouche-er';
import format from '../../../docs/specs/er-diagram-format.md?raw';

/** The sample of the description of the format, which is written as Cartouche writes it. */
const sample = /```yaml\n([\s\S]*?)```/.exec(format)![1]!;

const model: ErDiagram = {
  kind: 'er-diagram',
  version: 1,
  name: 'A',
  entities: [
    {
      position: { x: -0.4, y: 1.6 },
      attributes: [{ optional: false, unique: true, type: '', name: 'n' }],
      name: 'E',
      id: 'e',
    },
  ],
  relationships: [
    {
      cardinality: { to: 'many', from: 'one' },
      identifying: false,
      to: 'e',
      from: 'e',
      id: 'r',
    },
  ],
};

describe('writing an entity-relationship diagram', () => {
  it('has a fixed order, whole positions and no false or empty field', () => {
    expect(erDiagramKind.serialize(model)).toBe(`kind: er-diagram
version: 1
name: A
entities:
  - id: e
    name: E
    attributes:
      - name: n
        unique: true
    position:
      x: 0
      y: 2
relationships:
  - id: r
    from: e
    to: e
    cardinality:
      from: one
      to: many
`);
  });

  it('writes bends last in whole numbers, and leaves out an empty list', () => {
    const [relationship] = model.relationships;
    const written = (bends: readonly { x: number; y: number }[]) =>
      erDiagramKind.serialize({ ...model, relationships: [{ ...relationship!, bends }] });

    expect(written([{ x: 1.6, y: -0.4 }])).toBe(`${erDiagramKind.serialize(model)}    bends:
      - x: 2
        y: 0
`);
    expect(written([])).toBe(erDiagramKind.serialize(model));
  });

  it('gives the same bytes for the sample after a round trip', () => {
    expect(erDiagramKind.serialize(parseErDiagram(sample))).toBe(sample);
  });

  it('writes a JSON copy named *.er.json that reads back as the same model', async () => {
    const read = parseErDiagram(sample);
    const [file] = await erDiagramKind.exporters
      .find((e) => e.id === 'json')!
      .export(read, { baseName: 'shop' });
    const content = file!.content as string;

    expect(file).toMatchObject({ name: 'shop.er.json', mediaType: 'application/json' });
    expect(parseErDiagram(content)).toStrictEqual(read);
    expect(erDiagramKind.serialize(parseErDiagram(content))).toBe(sample);
  });

  it('writes a new diagram that can be read', () => {
    const created = erDiagramKind.create('New');
    expect(parseErDiagram(erDiagramKind.serialize(created))).toStrictEqual(created);
  });

  it('finds elements by id and path', () => {
    const read = parseErDiagram(sample);
    const { id } = read.relationships[0]!;
    expect(erDiagramKind.pathOf(read, id)).toEqual(['relationships', 0]);
    expect(erDiagramKind.elementAt(read, ['relationships', 0, 'label'])).toBe(id);
    expect(erDiagramKind.pathOf(read, 'none')).toBeUndefined();
    expect(erDiagramKind.elementAt(read, ['name'])).toBeUndefined();
  });
});
