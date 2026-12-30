// Texts written by hand for this repository in the forms of the PlantUML sequence guide, each with
// the diagram that is read from it.

import { readSequenceDiagramPlantUml, serializeSequenceDiagram } from '@gravionlabs/cartouche-uml';
import { describe, expect, it } from 'vitest';
import { plantUmlKind } from '../plantuml-kind';

const texts = import.meta.glob('./plantuml-texts/*.puml', {
  query: '?raw',
  import: 'default',
  eager: true,
});

describe('readSequenceDiagramPlantUml, texts written by hand', () => {
  it('has at least five texts', () => {
    expect(Object.keys(texts).length).toBeGreaterThanOrEqual(5);
  });

  it.each(Object.keys(texts))('reads %s', async (path) => {
    expect(plantUmlKind(texts[path]!).kind).toBe('sequence');
    const { model, notes } = readSequenceDiagramPlantUml(texts[path]!);
    const yaml = `${notes.map((note) => `# ${note}\n`).join('')}${serializeSequenceDiagram(model)}`;

    await expect(yaml).toMatchFileSnapshot(path.replace(/\.puml$/, '.uml.yaml'));
  });
});
