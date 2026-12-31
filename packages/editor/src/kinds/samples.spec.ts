/// <reference types="node" />
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { activityDiagramEditor } from './activity/activity-diagram-editor';
import { c4DiagramEditor } from './c4/c4-diagram-editor';
import { classDiagramEditor } from './class/class-diagram-editor';
import { componentDiagramEditor } from './component/component-diagram-editor';
import { deploymentDiagramEditor } from './deployment/deployment-diagram-editor';
import { dataFlowDiagramEditor } from './dfd/dfd-diagram-editor';
import { erDiagramEditor } from './er/er-diagram-editor';
import { flowchartEditor } from './flowchart/flowchart-editor';
import { mindMapEditor } from './mindmap/mindmap-editor';
import { sequenceEditor } from './sequence';
import { stateDiagramEditor } from './state/state-diagram-editor';
import { useCaseDiagramEditor } from './use-case/use-case-diagram-editor';

// The tests run in the folder of the package.
const folder = resolve(process.cwd(), '../../samples');
const names = readdirSync(folder).filter((name) =>
  /\.(uml|er|c4|mindmap|flow|dfd)\.yaml$/.test(name),
);
const read = (name: string) => readFileSync(resolve(folder, name), 'utf8');
const files = names.map(read);
const editors = [
  classDiagramEditor,
  sequenceEditor,
  erDiagramEditor,
  stateDiagramEditor,
  activityDiagramEditor,
  componentDiagramEditor,
  useCaseDiagramEditor,
  deploymentDiagramEditor,
  c4DiagramEditor,
  mindMapEditor,
  flowchartEditor,
  dataFlowDiagramEditor,
];

describe('the samples the new dialog lists', () => {
  it('are all files of samples/', async () => {
    const listed = await Promise.all(
      editors.flatMap(({ samples }) => samples!.map((s) => s.load())),
    );

    expect([...listed].sort(), 'add each file of samples/ to the samples.ts of its kind').toEqual(
      [...files].sort(),
    );
  });

  // The id is what a link names (`?sample=<id>`), and the site builds those links from the files.
  it('have the name of their file as id', async () => {
    const samples = editors.flatMap((editor) => editor.samples!);

    expect(samples.map(({ id }) => id).sort()).toEqual(
      names.map((name) => name.replace(/\.(uml|er|c4|mindmap|flow|dfd)\.yaml$/, '')).sort(),
    );
    for (const sample of samples) {
      expect(await sample.load()).toBe(read(names.find((n) => n.split('.')[0] === sample.id)!));
    }
  });

  it.each(editors)('have the title and description of their file: $label', async (editor) => {
    const { kind } = await editor.load();
    for (const sample of editor.samples!) {
      const { model } = kind.parse(await sample.load());

      expect(model).toMatchObject({ name: sample.name, description: sample.description });
    }
  });
});
