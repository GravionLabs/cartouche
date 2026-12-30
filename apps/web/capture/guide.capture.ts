// The pictures of the guide, one test for each, named after its pictures. The diagrams are those of
// `docs/examples`, and those of `samples/`.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Locator, Page } from '@playwright/test';
import {
  expect,
  gif,
  hasFfmpeg,
  openApp,
  openDiagram,
  settle,
  shots,
  test,
  unhover,
} from './helpers';

const sample = (name: string) =>
  readFileSync(join(import.meta.dirname, '../../../docs/examples', name), 'utf8');

const shop = readFileSync(join(import.meta.dirname, '../../../samples/shop.er.yaml'), 'utf8');

const entityNamed = (page: Page, name: string) =>
  page
    .locator('cx-er-canvas .f-node')
    .filter({ has: page.locator('.name', { hasText: new RegExp(`^${name}$`) }) });

async function openShop(page: Page, appUrl: string): Promise<void> {
  await openApp(page, appUrl);
  await openDiagram(page, 'shop.er.yaml', shop);
}

const classNamed = (page: Page, name: string) =>
  page
    .locator('cx-class-canvas .f-node')
    .filter({ has: page.locator('.name', { hasText: new RegExp(`^${name}$`) }) });

async function openClassDiagram(page: Page, appUrl: string, content?: string): Promise<void> {
  await openApp(page, appUrl);
  await openDiagram(page, 'order-domain.uml.yaml', content ?? sample('order-domain.uml.yaml'));
}

const inspectorOf = (page: Page) => page.getByRole('complementary', { name: 'Inspector' });

/** The middle of an element, once it stays where it is. */
async function middle(locator: Locator): Promise<{ x: number; y: number }> {
  await locator.click({ trial: true });
  const box = (await locator.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Draws a line from the dot of a class to another class; the app then asks for the kind. */
async function drawRelation(page: Page, from: Locator, to: Locator): Promise<void> {
  await from.hover();
  const start = await middle(from.locator('.cx-dot'));
  const end = await middle(to);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps: 10 });
  await page.mouse.up();
  await page.locator('dialog button[data-kind="association"]').waitFor();
}

// The picture of the start page of the site and of the README: a diagram and its YAML. The site
// shows it 1152 px wide, so the window is smaller than that of the other pictures, with more pixels
// for each one: the text stays readable there, and the file is 3200 px by 1800 px all the same.
test.describe('the start page picture', () => {
  test.use({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2.5 });

  test('hero', async ({ page, appUrl }) => {
    await openApp(page, appUrl);
    await openDiagram(
      page,
      'library.uml.yaml',
      readFileSync(join(import.meta.dirname, 'library.uml.yaml'), 'utf8'),
    );
    // Without the sidebar: with it the diagram is too small to be read on the site.
    await page.getByRole('button', { name: 'Diagrams', exact: true }).click();
    await page.getByRole('button', { name: 'Source', exact: true }).click();
    await page.locator('.cm-content').waitFor();
    // A panel narrower than it opens with: the toolbar then stays clear of the minimap.
    const resizer = await middle(page.getByRole('separator', { name: 'Resize source' }));
    await page.mouse.move(resizer.x, resizer.y);
    await page.mouse.down();
    await page.mouse.move(resizer.x + 60, resizer.y, { steps: 5 });
    await page.mouse.up();
    // The list of the kinds of relation would take a quarter of the canvas.
    const legend = page.locator('cx-relation-legend details');
    if (await legend.evaluate((details: HTMLDetailsElement) => details.open)) {
      await legend.locator('summary').click();
    }
    // The panel takes room from the canvas, so the diagram is fitted into what is left.
    await settle(page);
    await page.locator('[data-action="fit"]').click();
    await unhover(page);
    await shots(page, 'hero', { lossless: true });
  });
});

test('start-page', async ({ page, appUrl }) => {
  await openApp(page, appUrl);
  await unhover(page);
  await shots(page, 'start-page');
});

// The frame: toolbar, activity bar, sidebar, tabs, inspector with its rail and status bar.
test('window', async ({ page, appUrl }) => {
  await openClassDiagram(page, appUrl);
  await classNamed(page, 'Order').click();
  await expect(inspectorOf(page).locator('input').first()).toBeVisible();
  await unhover(page);
  await shots(page, 'window');
});

/** The files of the folder that the picture of the explorer shows, by their paths. */
const FOLDER = {
  'domain/order-domain.uml.yaml': sample('order-domain.uml.yaml'),
  'domain/shop.er.yaml': shop,
  'flows/place-order.uml.yaml': sample('place-order.uml.yaml'),
  'ticketing-context.c4.yaml': readFileSync(
    join(import.meta.dirname, '../../../samples/ticketing-context.c4.yaml'),
    'utf8',
  ),
};

test('explorer', async ({ page, appUrl }) => {
  // Only the desktop app has an explorer: the app gets its host, over a bridge that answers the
  // commands of the Rust part from the files of `FOLDER`.
  await page.addInitScript((files: Record<string, string>) => {
    const paths = Object.keys(files);
    const contentOf = (id: number) => files[paths[id]!]!;
    const nameOf = (path: string) => path.slice(path.lastIndexOf('/') + 1);
    // A file has its place in `paths` as its number; a folder gets one behind them.
    let folders = paths.length;
    const entries = (prefix: string): object[] => {
      const below = paths.filter((path) => path.startsWith(prefix));
      const names = [...new Set(below.map((path) => path.slice(prefix.length).split('/')[0]!))];
      return names.map((name) => {
        const id = paths.indexOf(prefix + name);
        return id < 0
          ? {
              kind: 'folder',
              id: folders++,
              name,
              entries: entries(`${prefix}${name}/`),
              unreadable: false,
            }
          : { kind: 'file', id, name };
      });
    };
    const root = { id: folders++, name: 'shop' };
    const commands: Record<string, (args: { id: number }) => unknown> = {
      open_folder: () => root,
      list_folder: () => ({
        root: { kind: 'folder', ...root, entries: entries(''), unreadable: false },
      }),
      open_entry: ({ id }) => ({
        id,
        name: nameOf(paths[id]!),
        content: contentOf(id),
        stamp: 'kept',
        readOnly: false,
        location: `~/shop/${paths[id]}`,
      }),
      file_stamp: () => 'kept',
      take_open_requests: () => [],
      recent_files: () => [],
      read_session: () => ({ files: [], active: null }),
      session_token: ({ id }) => String(id),
      app_version: () => '0.0.0',
    };
    Object.defineProperty(window, '__TAURI_INTERNALS__', {
      value: {
        transformCallback: () => 0,
        unregisterCallback: () => undefined,
        invoke: async (command: string, args: { id: number }) => commands[command]?.(args) ?? null,
      },
    });
  }, FOLDER);
  await openApp(page, appUrl);
  await page.getByRole('button', { name: 'Explorer', exact: true }).click();
  const explorer = page.getByRole('navigation', { name: 'Explorer' });
  await explorer.getByRole('button', { name: 'Open Folder…' }).click();
  const item = (name: string) => explorer.getByRole('treeitem', { name });
  await item('domain').click();
  await item('order-domain.uml.yaml').click();
  await page.locator('.f-node').first().waitFor();
  await unhover(page);
  await settle(page);
  await shots(page, 'explorer');
});

test('command-palette', async ({ page, appUrl }) => {
  await openClassDiagram(page, appUrl);
  await page.getByRole('button', { name: /command palette/i }).click();
  await expect(page.getByRole('combobox')).toBeFocused();
  await unhover(page);
  await shots(page, 'command-palette');
});

test('new-dialog', async ({ page, appUrl }) => {
  await openApp(page, appUrl);
  await page.locator('[data-file="new"]').first().click();
  await page.getByRole('button', { name: 'Empty class diagram' }).waitFor();
  // The pictures of the samples come in their own chunk.
  await expect
    .poll(() =>
      page
        .locator('cx-new-dialog img')
        .evaluateAll((images: HTMLImageElement[]) =>
          images.length > 0 ? images.every((image) => image.complete) : false,
        ),
    )
    .toBe(true);
  await unhover(page);
  await shots(page, 'new-dialog');
});

test('class-inspector', async ({ page, appUrl }) => {
  await openClassDiagram(page, appUrl);
  await classNamed(page, 'Order').click();
  await expect(inspectorOf(page).locator('input').first()).toBeVisible();
  await unhover(page);
  await shots(page, 'class-inspector');
});

test('relation-choice', async ({ page, appUrl }) => {
  await openClassDiagram(page, appUrl);
  await drawRelation(page, classNamed(page, 'PlaceOrder'), classNamed(page, 'Order'));
  await shots(page, 'relation-choice');
});

test('sequence-fragment', async ({ page, appUrl }) => {
  await openApp(page, appUrl);
  await openDiagram(page, 'place-order.uml.yaml', sample('place-order.uml.yaml'));
  await expect(page.locator('.operator', { hasText: 'alt' })).toBeVisible();
  await shots(page, 'sequence-fragment');
});

test('sequence-groups', async ({ page, appUrl }) => {
  await openApp(page, appUrl);
  const path = join(import.meta.dirname, '../../../samples/oauth-code-flow.uml.yaml');
  await openDiagram(page, 'oauth-code-flow.uml.yaml', readFileSync(path, 'utf8'));
  await page.locator('.group-name', { hasText: 'Provider' }).click();
  await expect(page.locator('cx-sequence-inspector input[name="name"]')).toBeVisible();
  await unhover(page);
  await shots(page, 'sequence-groups');
});

test('source-panel', async ({ page, appUrl }) => {
  await openClassDiagram(page, appUrl);
  await page.getByRole('button', { name: 'Source', exact: true }).click();
  await page.locator('.cm-content').waitFor();
  await unhover(page);
  await shots(page, 'source-panel');
});

test('problems', async ({ page, appUrl }) => {
  // The sample with two mistakes: a relation to a class that is not there, and a name used twice.
  const broken = sample('order-domain.uml.yaml')
    .replace('    to: order-repository\n', '    to: order-store\n')
    .replace('    name: OrderLine\n', '    name: Order\n');
  await openClassDiagram(page, appUrl, broken);
  await page.locator('[data-action="problems"]').click();
  await page.locator('[role="dialog"][aria-label="Problems"] button').first().waitFor();
  await unhover(page);
  await shots(page, 'problems');
});

test('export-menu', async ({ page, appUrl }) => {
  await openClassDiagram(page, appUrl);
  await page.locator('[data-action="export"]').click();
  await page.locator('[data-export="save"]').first().waitFor();
  await unhover(page);
  await shots(page, 'export-menu');
});

test('draw-a-class-diagram', async ({ browser, appUrl }) => {
  const missing = 'ffmpeg is not installed: the GIF draw-a-class-diagram.gif is skipped.';
  if (!hasFfmpeg()) console.warn(missing);
  test.skip(!hasFfmpeg(), missing);

  await gif(browser, 'draw-a-class-diagram', async (page, frame) => {
    const canvas = page.locator('cx-class-canvas');
    const classes = canvas.locator('.f-node');
    const still = async (holdMs?: number) => {
      await unhover(page);
      await settle(page);
      await frame(holdMs);
    };
    const rename = async (node: Locator, name: string) => {
      await node.click();
      await page.keyboard.press('F2');
      const field = canvas.getByRole('textbox', { name: 'Name' });
      await field.fill(name);
      await frame();
      await field.press('Enter');
      await still();
    };

    await openApp(page, appUrl);
    await still(900);
    await page.locator('[data-file="new"]').first().click();
    await still();
    await page.getByRole('button', { name: 'Empty class diagram' }).click();
    await expect(canvas.getByText('This class diagram is empty.')).toBeVisible();
    await still();
    await canvas.getByRole('button', { name: 'Add class' }).click();
    await still();
    await rename(classes, 'Order');
    await page.locator('[data-action="add-class"]').click();
    await still();
    await rename(classes.filter({ hasNot: page.getByText('Order', { exact: true }) }), 'OrderLine');
    await drawRelation(page, classNamed(page, 'Order'), classNamed(page, 'OrderLine'));
    await frame(1200);
    await page.locator('dialog button[data-kind="composition"]').click();
    await still(2000);
  });
});

test('sequence-message', async ({ page, appUrl }) => {
  await openApp(page, appUrl);
  await openDiagram(page, 'place-order.uml.yaml', sample('place-order.uml.yaml'));
  await page.getByRole('button', { name: /^Add a message at place 2 of/ }).click();
  await page.getByRole('textbox', { name: 'Message text' }).fill('check stock');
  await unhover(page);
  await shots(page, 'sequence-message');
});

test('shortcuts', async ({ page, appUrl }) => {
  await openClassDiagram(page, appUrl);
  await page.keyboard.press('?');
  await page.locator('dialog[open]').waitFor();
  await unhover(page);
  await shots(page, 'shortcuts');
});

test('er-inspector', async ({ page, appUrl }) => {
  await openShop(page, appUrl);
  await entityNamed(page, 'Order').click();
  await expect(inspectorOf(page).locator('input').first()).toBeVisible();
  await unhover(page);
  await shots(page, 'er-inspector');
});

test('er-cardinality', async ({ page, appUrl }) => {
  await openShop(page, appUrl);
  const from = entityNamed(page, 'Category');
  await from.hover();
  const start = await middle(from.locator('.cx-dot'));
  const end = await middle(entityNamed(page, 'Payment'));
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps: 10 });
  await page.mouse.up();
  await page.getByRole('button', { name: 'Add relationship' }).waitFor();
  await unhover(page);
  await shots(page, 'er-cardinality');
});

test('er-relationship', async ({ page, appUrl }) => {
  await openShop(page, appUrl);
  const line = page.locator('cx-er-canvas .f-connection[aria-label$="contains"]');
  // A point of the line itself: it has corners, so the middle of its box is beside it.
  const point = await line
    .locator('.f-connection-path')
    .first()
    .evaluate((path: SVGPathElement) => {
      const at = path.getPointAtLength(path.getTotalLength() / 4);
      const { x, y } = at.matrixTransform(path.getScreenCTM()!);
      return { x, y };
    });
  await page.mouse.click(point.x, point.y);
  await expect(inspectorOf(page).locator('select[name="from"]')).toBeVisible();
  await unhover(page);
  await shots(page, 'er-relationship');
});

test('er-export', async ({ page, appUrl }) => {
  await openShop(page, appUrl);
  await page.locator('[data-action="export"]').click();
  await page.locator('[data-export="save"]').first().waitFor();
  await unhover(page);
  await shots(page, 'er-export');
});

async function openSample(
  page: Page,
  appUrl: string,
  id: string,
  ending: 'uml.yaml' | 'c4.yaml' | 'mindmap.yaml' | 'flow.yaml' | 'dfd.yaml' = 'uml.yaml',
): Promise<void> {
  await openApp(page, appUrl);
  const file = `${id}.${ending}`;
  await openDiagram(
    page,
    file,
    readFileSync(join(import.meta.dirname, '../../../samples', file), 'utf8'),
  );
}

test('state-inspector', async ({ page, appUrl }) => {
  await openSample(page, appUrl, 'order-lifecycle');
  await page
    .locator('cx-state-canvas .f-node')
    .filter({ has: page.locator('.name', { hasText: /^Paid$/ }) })
    .click();
  await expect(inspectorOf(page).locator('input').first()).toBeVisible();
  await unhover(page);
  await shots(page, 'state-inspector');
});

test('state-nested', async ({ page, appUrl }) => {
  await openSample(page, appUrl, 'media-player');
  await expect(page.locator('cx-state-canvas .name', { hasText: /^Track loaded$/ })).toBeVisible();
  await unhover(page);
  await shots(page, 'state-nested');
});

test('state-transition', async ({ page, appUrl }) => {
  await openSample(page, appUrl, 'order-lifecycle');
  const line = page.locator('cx-state-canvas .f-connection[aria-label*="payment received"]');
  // A point of the line itself: it has corners, so the middle of its box is beside it.
  const point = await line
    .locator('.f-connection-path')
    .first()
    .evaluate((path: SVGPathElement) => {
      const at = path.getPointAtLength(path.getTotalLength() / 8);
      const { x, y } = at.matrixTransform(path.getScreenCTM()!);
      return { x, y };
    });
  await page.mouse.click(point.x, point.y);
  await expect(inspectorOf(page).locator('input[name="line"]')).toBeVisible();
  await unhover(page);
  await shots(page, 'state-transition');
});

test('activity-decision', async ({ page, appUrl }) => {
  await openSample(page, appUrl, 'sign-in-retry');
  await page.locator('cx-activity-canvas .activity-decision').first().click();
  await expect(inspectorOf(page).locator('input[name^="guard-"]').first()).toBeVisible();
  await unhover(page);
  await shots(page, 'activity-decision');
});

test('activity-fork', async ({ page, appUrl }) => {
  await openSample(page, appUrl, 'order-fulfillment');
  await expect(page.locator('cx-activity-canvas .activity-fork')).toHaveCount(2);
  await unhover(page);
  await shots(page, 'activity-fork');
});

test('activity-lanes', async ({ page, appUrl }) => {
  await openSample(page, appUrl, 'order-return');
  await expect(page.locator('cx-activity-canvas .activity-lane')).toHaveCount(4);
  // With nothing selected the inspector lists the lanes.
  await expect(page.getByRole('button', { name: 'Add lane' })).toBeVisible();
  await unhover(page);
  await shots(page, 'activity-lanes');
});

test('component-inspector', async ({ page, appUrl }) => {
  await openSample(page, appUrl, 'web-shop-services');
  await page
    .locator('cx-component-canvas .f-node[aria-label="Component Orders, «service»"]')
    .click();
  await expect(inspectorOf(page).locator('input[name="stereotype"]')).toHaveValue('service');
  await unhover(page);
  await shots(page, 'component-inspector');
});

test('component-packages', async ({ page, appUrl }) => {
  await openSample(page, appUrl, 'layered-application');
  await expect(page.locator('cx-component-canvas .f-group')).toHaveCount(3);
  await unhover(page);
  await shots(page, 'component-packages');
});

test('component-parts', async ({ page, appUrl }) => {
  await openSample(page, appUrl, 'order-service-parts');
  await expect(page.locator('cx-component-canvas .f-group')).toHaveCount(1);
  await unhover(page);
  await shots(page, 'component-parts');
});

const useCaseNamed = (page: Page, label: string) =>
  page.locator(`cx-use-case-canvas .f-node[aria-label="${label}"]`);

test('use-case-actors', async ({ page, appUrl }) => {
  await openSample(page, appUrl, 'library-lending');
  await expect(page.locator('cx-use-case-canvas .f-group')).toHaveCount(1);
  await unhover(page);
  await shots(page, 'use-case-actors');
});

test('use-case-relations', async ({ page, appUrl }) => {
  await openSample(page, appUrl, 'online-banking');
  await expect(page.locator('cx-use-case-canvas .f-group')).toHaveCount(1);
  await unhover(page);
  await shots(page, 'use-case-relations');
});

test('use-case-inspector', async ({ page, appUrl }) => {
  await openSample(page, appUrl, 'web-shop-use-cases');
  await useCaseNamed(page, 'Use case Place an order').click();
  await expect(inspectorOf(page).locator('input[name="name"]')).toHaveValue('Place an order');
  await unhover(page);
  await shots(page, 'use-case-inspector');
});

test('deployment-nodes', async ({ page, appUrl }) => {
  await openSample(page, appUrl, 'web-app-servers');
  await expect(page.locator('cx-deployment-canvas .f-group')).toHaveCount(4);
  await unhover(page);
  await shots(page, 'deployment-nodes');
});

test('deployment-relations', async ({ page, appUrl }) => {
  await openSample(page, appUrl, 'device-cloud');
  await expect(page.locator('cx-deployment-canvas .f-group')).toHaveCount(4);
  await unhover(page);
  await shots(page, 'deployment-relations');
});

test('deployment-inspector', async ({ page, appUrl }) => {
  await openSample(page, appUrl, 'cluster-services');
  // By its heading: the artifact inside takes the middle of the node.
  await page
    .locator('cx-deployment-canvas .f-group .heading')
    .filter({ hasText: 'Orders' })
    .click();
  const inspector = page.getByRole('complementary', { name: 'Inspector' });
  await expect(inspector.locator('input[name="stereotype"]')).toHaveValue('container');
  await unhover(page);
  await shots(page, 'deployment-inspector');
});

test('c4-context', async ({ page, appUrl }) => {
  await openSample(page, appUrl, 'ticketing-context', 'c4.yaml');
  await expect(page.locator('cx-c4-canvas .f-node')).toHaveCount(5);
  await unhover(page);
  await shots(page, 'c4-context');
});

test('c4-containers', async ({ page, appUrl }) => {
  await openSample(page, appUrl, 'ticketing-containers', 'c4.yaml');
  await expect(page.locator('cx-c4-canvas .f-group')).toHaveCount(1);
  await unhover(page);
  await shots(page, 'c4-containers');
});

test('c4-inspector', async ({ page, appUrl }) => {
  await openSample(page, appUrl, 'ticketing-containers', 'c4.yaml');
  await page.locator('cx-c4-canvas .f-node .name', { hasText: /^Database$/ }).click();
  const inspector = page.getByRole('complementary', { name: 'Inspector' });
  await expect(inspector.locator('input[name="technology"]')).toHaveValue('PostgreSQL');
  await unhover(page);
  await shots(page, 'c4-inspector');
});

test('c4-export', async ({ page, appUrl }) => {
  await openSample(page, appUrl, 'ticketing-containers', 'c4.yaml');
  await page.locator('[data-action="export"]').click();
  await page.locator('[data-export="save"]').first().waitFor();
  await unhover(page);
  await shots(page, 'c4-export');
});

const topicNamed = (page: Page, text: string) =>
  page
    .locator('cx-mindmap-canvas .f-node')
    .filter({ has: page.locator('.text', { hasText: new RegExp(`^${text}$`) }) });

test('mindmap-typing', async ({ page, appUrl }) => {
  await openSample(page, appUrl, 'product-launch', 'mindmap.yaml');
  await topicNamed(page, 'Pricing').click();
  await page.keyboard.press('Enter');
  await page.locator('cx-mindmap-canvas cx-rename-field textarea').fill('Payment methods');
  await page.keyboard.press('Enter');
  await expect(topicNamed(page, 'Payment methods')).toBeVisible();
  await unhover(page);
  await shots(page, 'mindmap-typing');
});

test('mindmap-dragging', async ({ page, appUrl }) => {
  await openSample(page, appUrl, 'product-launch', 'mindmap.yaml');
  const start = await middle(topicNamed(page, 'Pricing'));
  const end = await middle(topicNamed(page, 'Support'));
  // Held near its top and moved to the lower edge of the other one, so it does not hide that.
  await page.mouse.move(start.x, start.y - 12);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y + 12, { steps: 10 });
  // The mark of where the branch would go; the button stays down for both themes.
  await expect(page.locator('cx-mindmap-canvas .topic-card[class*="drop-"]')).toHaveCount(1);
  await shots(page, 'mindmap-dragging');
  await page.keyboard.press('Escape');
  await page.mouse.up();
});

test('mindmap-folding', async ({ page, appUrl }) => {
  await openSample(page, appUrl, 'product-launch', 'mindmap.yaml');
  await page.getByRole('button', { name: 'Fold Product', exact: true }).click();
  await page.getByRole('button', { name: 'Fold Support', exact: true }).click();
  await expect(page.locator('cx-mindmap-canvas .fold.closed')).toHaveCount(2);
  await unhover(page);
  await shots(page, 'mindmap-folding');
});

test('mindmap-export', async ({ page, appUrl }) => {
  await openSample(page, appUrl, 'product-launch', 'mindmap.yaml');
  await page.locator('[data-action="export"]').click();
  await page.locator('[data-export="save"]').first().waitFor();
  await unhover(page);
  await shots(page, 'mindmap-export');
});

test('flowchart-drawing', async ({ page, appUrl }) => {
  await openSample(page, appUrl, 'bug-triage', 'flow.yaml');
  await page.locator('cx-flowchart-canvas .f-node', { hasText: 'Reproduced?' }).click();
  await expect(inspectorOf(page).locator('select[name="shape"]')).toHaveValue('decision');
  await unhover(page);
  await shots(page, 'flowchart-drawing');
});

test('flowchart-groups', async ({ page, appUrl }) => {
  await openSample(page, appUrl, 'expense-claim', 'flow.yaml');
  await expect(page.locator('cx-flowchart-canvas .flow-frame')).toHaveCount(3);
  await unhover(page);
  await shots(page, 'flowchart-groups');
});

test('flowchart-mermaid', async ({ page, appUrl }) => {
  await openApp(page, appUrl);
  await openDiagram(
    page,
    'release.mmd',
    [
      'flowchart LR',
      '  start([Tag pushed]) --> build[Build]',
      '  build --> green{Tests green?}',
      '  green -->|yes| publish[[Publish]]',
      '  green -->|no| fix[Fix the failure]',
      '  fix -.-> build',
      '  style publish fill:#dfd',
      '',
    ].join('\n'),
  );
  await expect(page.locator('cx-flowchart-canvas .f-node')).toHaveCount(5);
  await shots(page, 'flowchart-mermaid');
});

test('flowchart-export', async ({ page, appUrl }) => {
  await openSample(page, appUrl, 'expense-claim', 'flow.yaml');
  await page.locator('[data-action="export"]').click();
  await page.locator('[data-export="save"]').first().waitFor();
  await unhover(page);
  await shots(page, 'flowchart-export');
});

test('dfd-boundaries', async ({ page, appUrl }) => {
  await openSample(page, appUrl, 'checkout-data-flow', 'dfd.yaml');
  await expect(page.locator('cx-dfd-canvas .f-group')).toHaveCount(2);
  await unhover(page);
  await shots(page, 'dfd-boundaries');
});

test('dfd-inspector', async ({ page, appUrl }) => {
  await openSample(page, appUrl, 'checkout-data-flow', 'dfd.yaml');
  await page
    .locator('cx-dfd-canvas')
    .getByText(/\[HTTPS\]/)
    .last()
    .click();
  const inspector = page.getByRole('complementary', { name: 'Inspector' });
  await expect(inspector.getByRole('list', { name: 'Crosses trust boundaries' })).toBeVisible();
  await unhover(page);
  await shots(page, 'dfd-inspector');
});
