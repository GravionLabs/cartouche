// Texts written by hand for this repository in the forms of the PlantUML class guide, each with the
// diagram that is read from it.

import { readClassDiagramPlantUml, serializeClassDiagram } from '@gravionlabs/cartouche-uml';
import { describe, expect, it } from 'vitest';

const texts = import.meta.glob('./plantuml-texts/*.puml', {
  query: '?raw',
  import: 'default',
  eager: true,
});

describe('readClassDiagramPlantUml, texts written by hand', () => {
  it('has at least five texts', () => {
    expect(Object.keys(texts).length).toBeGreaterThanOrEqual(5);
  });

  it.each(Object.keys(texts))('reads %s', async (path) => {
    const { model, notes } = readClassDiagramPlantUml(texts[path]!);
    const yaml = `${notes.map((note) => `# ${note}\n`).join('')}${serializeClassDiagram(model)}`;

    await expect(yaml).toMatchFileSnapshot(path.replace(/\.puml$/, '.uml.yaml'));
  });
});
