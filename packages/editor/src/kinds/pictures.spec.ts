/// <reference types="node" />
// The committed pictures of the samples are what the kinds draw of `samples/` today. With
// `UPDATE_PICTURES=1` (the script `pictures`) they are written instead.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { DiagramKind } from '@gravionlabs/cartouche-format';
import type { SamplePicture } from '../documents/editor-kind';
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
const samplesFolder = resolve(process.cwd(), '../../samples');
const files = readdirSync(samplesFolder);
const editors = [
  { folder: 'activity', editor: activityDiagramEditor },
  { folder: 'c4', editor: c4DiagramEditor },
  { folder: 'class', editor: classDiagramEditor },
  { folder: 'component', editor: componentDiagramEditor },
  { folder: 'deployment', editor: deploymentDiagramEditor },
  { folder: 'dfd', editor: dataFlowDiagramEditor },
  { folder: 'er', editor: erDiagramEditor },
  { folder: 'flowchart', editor: flowchartEditor },
  { folder: 'mindmap', editor: mindMapEditor },
  { folder: 'sequence', editor: sequenceEditor },
  { folder: 'state', editor: stateDiagramEditor },
  { folder: 'use-case', editor: useCaseDiagramEditor },
];

/** The title and the description are left out: the dialog hides the picture from screen readers. */
const small = (svg: string) =>
  svg
    .replace(/<(title|desc) [^>]*>[\s\S]*?<\/\1>\n/g, '')
    .replace(/ role="img" aria-labelledby="[^"]*" aria-describedby="[^"]*"/, '');

const pathOf = (folder: string) => resolve(process.cwd(), `src/kinds/${folder}/pictures.json`);

describe('the pictures of the samples', () => {
  it.each(editors)('of the folder $folder are up to date', async ({ folder, editor }) => {
    const kind = (await editor.load()).kind as DiagramKind<unknown>;
    const drawn: Record<string, SamplePicture> = {};
    for (const sample of editor.samples!) {
      const file = files.find((name) => name.split('.')[0] === sample.id)!;
      const { model } = kind.parse(readFileSync(resolve(samplesFolder, file), 'utf8'));
      drawn[sample.id] = {
        light: small(kind.svg(model, { theme: 'light' })),
        dark: small(kind.svg(model, { theme: 'dark' })),
      };
    }
    const path = pathOf(folder);
    const text = `${JSON.stringify(drawn, null, 2)}\n`;
    if (process.env['UPDATE_PICTURES']) writeFileSync(path, text);

    expect(
      readFileSync(path, 'utf8') === text,
      `${path} is out of date: run "pnpm --filter @gravionlabs/cartouche-editor pictures"`,
    ).toBe(true);
  });

  // The pictures that are imported are those of before the script wrote them.
  describe.skipIf(process.env['UPDATE_PICTURES'])('as the dialog imports them', () => {
    it.each(editors)(
      'of the folder $folder belong to their samples',
      async ({ folder, editor }) => {
        const file = JSON.parse(readFileSync(pathOf(folder), 'utf8')) as Record<string, unknown>;
        for (const sample of editor.samples!) {
          expect(await sample.picture!()).toEqual(file[sample.id]);
        }
      },
    );
  });
});
