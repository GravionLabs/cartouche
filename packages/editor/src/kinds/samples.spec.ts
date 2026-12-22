/// <reference types="node" />
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { classDiagramEditor } from './class/class-diagram-editor';
import { sequenceEditor } from './sequence';

// The tests run in the folder of the package.
const folder = resolve(process.cwd(), '../../samples');
const files = readdirSync(folder)
  .filter((name) => name.endsWith('.uml.yaml'))
  .map((name) => readFileSync(resolve(folder, name), 'utf8'));
const editors = [classDiagramEditor, sequenceEditor];

describe('the samples the new dialog lists', () => {
  it('are all files of samples/', async () => {
    const listed = await Promise.all(
      editors.flatMap(({ samples }) => samples!.map((s) => s.load())),
    );

    expect([...listed].sort()).toEqual([...files].sort());
  });

  it.each(editors)('have the title and description of their file: $label', async (editor) => {
    const { kind } = await editor.load();
    for (const sample of editor.samples!) {
      const { model } = kind.parse(await sample.load());

      expect(model).toMatchObject({ name: sample.name, description: sample.description });
    }
  });
});
