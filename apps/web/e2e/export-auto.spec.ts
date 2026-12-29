// The SVG of the theme `auto` in a browser, the one program that chooses its colors: in light and in dark
// it looks like the picture of that theme. It needs no app, so it draws with the kinds themselves.

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { c4DiagramKind } from '@gravionlabs/cartouche-c4';
import { erDiagramKind } from '@gravionlabs/cartouche-er';
import { flowchartKind } from '@gravionlabs/cartouche-flowchart';
import { createKindRegistry, openDocument, type SvgOptions } from '@gravionlabs/cartouche-format';
import { mindMapKind } from '@gravionlabs/cartouche-mindmap';
import {
  activityDiagramKind,
  classDiagramKind,
  componentDiagramKind,
  deploymentDiagramKind,
  sequenceDiagramKind,
  stateDiagramKind,
  useCaseDiagramKind,
} from '@gravionlabs/cartouche-uml';

type Theme = NonNullable<SvgOptions['theme']>;

const ROOT = join(import.meta.dirname, '../../..');

const registry = createKindRegistry([
  classDiagramKind,
  sequenceDiagramKind,
  stateDiagramKind,
  activityDiagramKind,
  componentDiagramKind,
  useCaseDiagramKind,
  deploymentDiagramKind,
  erDiagramKind,
  c4DiagramKind,
  mindMapKind,
  flowchartKind,
]);

/** One of each kind, with colors of elements. */
const DIAGRAMS = [
  'docs/examples/order-domain.uml.yaml',
  'samples/oauth-code-flow.uml.yaml',
  'testdata/state-diagram/player.uml.yaml',
  'testdata/activity-diagram/placed.uml.yaml',
  'testdata/component-diagram/shop.uml.yaml',
  'testdata/use-case-diagram/library.uml.yaml',
  'testdata/deployment-diagram/shop.uml.yaml',
  'samples/shop.er.yaml',
  'testdata/c4-diagram/container.c4.yaml',
  'testdata/mindmap/launch.mindmap.yaml',
  'testdata/flowchart/shapes.flow.yaml',
];

async function open(file: string) {
  return openDocument(await readFile(join(ROOT, file), 'utf8'), registry);
}

/** What the page looks like with the SVG in an `<img>`, as a page that embeds the file has it. */
async function embedded(page: Page, svg: string): Promise<Buffer> {
  const src = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
  await page.setContent(`<body style="margin: 0"><img alt="" src="${src}"></body>`);
  const image = page.locator('img');
  await image.evaluate((element: HTMLImageElement) => element.decode());
  return image.screenshot();
}

test('there is a diagram of every kind', async () => {
  const kinds = await Promise.all(DIAGRAMS.map(async (file) => (await open(file)).kind.id));

  expect(new Set(kinds)).toEqual(new Set(registry.all().map(({ id }) => id)));
});

for (const file of DIAGRAMS) {
  test(`${file} follows light and dark in one SVG`, async ({ page }) => {
    const { kind, model } = await open(file);
    const drawings = [
      (theme: Theme) => kind.svg(model, { theme }),
      // The comparison with an empty diagram: everything of the file is marked as added.
      (theme: Theme) => kind.diffSvg!(kind.create('empty'), model, { theme }),
    ];
    for (const draw of drawings) {
      const seen: Buffer[] = [];
      for (const colorScheme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme });
        const auto = await embedded(page, draw('auto'));
        const expected = await embedded(page, draw(colorScheme));

        expect(auto.equals(expected), `looks like the ${colorScheme} picture`).toBe(true);
        seen.push(auto);
      }
      expect(seen[0]!.equals(seen[1]!), 'light and dark differ').toBe(false);
    }
  });
}

test('drawings that are part of one page keep their own colors', async ({ page }) => {
  const { kind, model } = await open('testdata/mindmap/launch.mindmap.yaml');
  const both = (theme: Theme) =>
    ['a-', '1 b.'].map((idPrefix) => kind.svg(model, { theme, idPrefix })).join('');
  await page.emulateMedia({ colorScheme: 'dark' });

  await page.setContent(both('auto'));
  const auto = await page.screenshot();
  await page.setContent(both('dark'));

  expect(auto.equals(await page.screenshot())).toBe(true);
});
