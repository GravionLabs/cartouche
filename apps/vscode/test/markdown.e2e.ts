import { expect, test } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { command, diagram, startVsCode, type VsCode } from './vscode';

const PAGE = `# Models

![observer](observer.uml.yaml)

![from the folder](/observer.uml.yaml)

\`\`\`uml
kind: class-diagram
version: 1
name: Fenced
classes:
  - id: a
    name: Order
\`\`\`

\`\`\`uml
kind: state-diagram
version: 1
name: Door
states:
  - id: closed
    name: Closed
\`\`\`

\`\`\`uml
kind: activity-diagram
version: 1
name: Parcel
nodes:
  - id: pack
    name: Pack goods
\`\`\`

\`\`\`uml
kind: component-diagram
version: 1
name: Shop
elements:
  - id: cart
    name: Cart
\`\`\`

\`\`\`uml
kind: use-case-diagram
version: 1
name: Shop
elements:
  - id: pay
    name: Pay
\`\`\`

\`\`\`uml
kind: deployment-diagram
version: 1
name: Shop
elements:
  - id: server
    name: Server
\`\`\`

\`\`\`c4
kind: c4-diagram
version: 1
name: Shop
elements:
  - id: web
    name: Web app
\`\`\`

\`\`\`mindmap
kind: mindmap
version: 1
name: Plan
root:
  id: plan
  text: Plan
\`\`\`

\`\`\`flow
kind: flowchart
version: 1
name: Order
nodes:
  - id: start
    text: Start
\`\`\`

\`\`\`uml
kind: nothing
\`\`\`

The end.

![order](order.flow.yaml)
`;

const FLOW = `kind: flowchart
version: 1
name: Linked
nodes:
  - id: start
    text: Start
`;

let code: VsCode | undefined;

test.afterEach(async () => {
  // Forgotten first: a test whose start fails must not close the VS Code of the one before.
  const started = code;
  code = undefined;
  await started?.close();
  expect(started?.violations ?? []).toEqual([]);
});

test('draws diagrams in the Markdown preview and follows the saved files', async () => {
  code = await startVsCode('models.md', {}, { 'models.md': PAGE, 'order.flow.yaml': FLOW });
  const { window, folder } = code;
  await command(window, 'Markdown: Open Preview');
  const preview = diagram(window);

  // One picture of each diagram is shown: the one for the theme.
  const shown = preview.locator('.cartouche-diagram img:visible');
  await expect(shown).toHaveCount(12);
  const dark = await preview.locator('body.vscode-dark').count();
  for (const picture of await shown.all()) {
    await expect(picture).toHaveClass(`cartouche-diagram-${dark ? 'dark' : 'light'}`);
    await expect
      .poll(() => picture.evaluate((img: HTMLImageElement) => img.naturalWidth))
      .toBeGreaterThan(0);
  }
  await expect(preview.locator('.cartouche-diagram-error')).toContainText(
    'Diagram, line 1: Unknown kind "nothing"',
  );
  await expect(preview.getByText('The end.')).toBeVisible();

  const file = join(folder, 'observer.uml.yaml');
  writeFileSync(file, readFileSync(file, 'utf8').replace(/^name: .*$/m, 'name: Changed'));
  await expect(shown.first()).toHaveAttribute('alt', /^Changed\. /);

  // After the first picture has come, so that no refresh of that save is still to come.
  writeFileSync(join(folder, 'order.flow.yaml'), FLOW.replace('name: Linked', 'name: Saved'));
  await expect(shown.last()).toHaveAttribute('alt', /^Saved\. /);
});
