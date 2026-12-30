import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assetOf, writeAssets } from '../src/lib/assets';
import { drawPictures, drawSamples } from '../src/lib/pictures';
import { readSamples } from '../src/lib/samples';

const repo = fileURLToPath(new URL('../../..', import.meta.url));

describe('the pictures of the examples', () => {
  const pictures = drawPictures(repo);
  // The picture of a shared link: the social preview of the repository.
  const socialPreview = readFileSync(join(repo, '.github/social-preview.png'));

  it('are of class and sequence diagrams, in light and dark', () => {
    expect([...pictures.keys()]).toEqual([
      'examples/order-domain-light.svg',
      'examples/order-domain-dark.svg',
      'examples/place-order-light.svg',
      'examples/place-order-dark.svg',
    ]);
  });

  // `cartouche export --check` on them passes (.github/workflows/diagrams.yml): no prefix on the ids.
  it('have the ids of an export of the command', () => {
    for (const svg of pictures.values()) expect(svg).toContain('<title id="title">');
  });

  // The copies that GitHub shows. After a change of a renderer or an example: `vitest run -u`.
  it.each([...pictures])('are stored for GitHub as drawn: %s', async (name, svg) => {
    await expect(svg).toMatchFileSnapshot(join(repo, 'docs/images', name));
  });

  it('are written into the built site, next to the logo', () => {
    const out = mkdtempSync(join(tmpdir(), 'site-'));
    writeAssets(repo, out);
    for (const [name, svg] of [...pictures, ...drawSamples(repo)]) {
      expect(readFileSync(join(out, 'images', name), 'utf8')).toBe(svg);
    }
    expect(readFileSync(join(out, 'logo.svg'), 'utf8')).toContain('<svg');
    expect(readFileSync(join(out, 'social-preview.png'))).toEqual(socialPreview);
    rmSync(out, { recursive: true });
  });

  it('are served by the dev server, and nothing outside the assets is', () => {
    const [name, svg] = [...pictures][0]!;
    expect(assetOf(repo, `/cartouche/images/${name}`)).toBe(svg);
    expect(assetOf(repo, '/cartouche/social-preview.png')).toEqual(socialPreview);
    expect(assetOf(repo, '/cartouche/images/%2e%2e/index.md')).toBeNull();
  });
});

describe('the samples', () => {
  const samples = readSamples(repo);
  const files = readdirSync(join(repo, 'samples'));

  it('are every file of samples/, with title and description', () => {
    expect(samples.map(({ file }) => file)).toEqual(files.sort());
    for (const { title, description } of samples) {
      expect(title).not.toBe('');
      expect(description).not.toBe('');
    }
  });

  it('include a shop, a blog and a library of entity-relationship diagrams', () => {
    const er = samples.filter(({ kind }) => kind === 'er-diagram');
    expect(er.map(({ id }) => id)).toEqual(['blog', 'library', 'shop']);
  });

  it('include an order, a door, a player, a dispatch and a call of state diagrams', () => {
    const state = samples.filter(({ kind }) => kind === 'state-diagram');
    expect(state.map(({ id }) => id)).toEqual([
      'door-lock',
      'media-player',
      'order-dispatch',
      'order-lifecycle',
      'phone-call',
    ]);
  });

  it('include an order, a return, a sign-in and a review of activity diagrams', () => {
    const activity = samples.filter(({ kind }) => kind === 'activity-diagram');
    expect(activity.map(({ id }) => id)).toEqual([
      'change-review',
      'order-fulfillment',
      'order-return',
      'sign-in-retry',
    ]);
  });

  it('include a web shop, layers and parts of component diagrams', () => {
    const component = samples.filter(({ kind }) => kind === 'component-diagram');
    expect(component.map(({ id }) => id)).toEqual([
      'layered-application',
      'order-service-parts',
      'web-shop-services',
    ]);
  });

  it('include a shop, a library and a bank of use case diagrams', () => {
    const useCase = samples.filter(({ kind }) => kind === 'use-case-diagram');
    expect(useCase.map(({ id }) => id)).toEqual([
      'library-lending',
      'online-banking',
      'web-shop-use-cases',
    ]);
  });

  it('include servers, a cluster and a device of deployment diagrams', () => {
    const deployment = samples.filter(({ kind }) => kind === 'deployment-diagram');
    expect(deployment.map(({ id }) => id)).toEqual([
      'cluster-services',
      'device-cloud',
      'web-app-servers',
    ]);
  });

  it('include the context and the containers of one system as C4 diagrams', () => {
    const c4 = samples.filter(({ kind }) => kind === 'c4-diagram');
    expect(c4.map(({ id }) => id)).toEqual(['ticketing-containers', 'ticketing-context']);
  });

  it('include a product launch and a study plan as mind maps', () => {
    const mindMaps = samples.filter(({ kind }) => kind === 'mindmap');
    expect(mindMaps.map(({ id }) => id)).toEqual(['product-launch', 'study-plan']);
  });

  it('include a bug triage and an expense claim as flowcharts', () => {
    const flowcharts = samples.filter(({ kind }) => kind === 'flowchart');
    expect(flowcharts.map(({ id }) => id)).toEqual(['bug-triage', 'expense-claim']);
    expect(flowcharts.filter(({ text }) => text.includes('type: group'))).toHaveLength(1);
  });

  it('include a checkout and a password reset as data flow diagrams', () => {
    const dataFlow = samples.filter(({ kind }) => kind === 'data-flow-diagram');
    expect(dataFlow.map(({ id }) => id)).toEqual(['checkout-data-flow', 'password-reset']);
  });

  it('may be of a deployment diagram', () => {
    const root = mkdtempSync(join(tmpdir(), 'site-deployment-'));
    mkdirSync(join(root, 'samples'));
    copyFileSync(
      join(repo, 'testdata/deployment-diagram/shop.uml.yaml'),
      join(root, 'samples/shop.uml.yaml'),
    );

    expect(readSamples(root)).toMatchObject([{ id: 'shop', kind: 'deployment-diagram' }]);
    expect([...drawSamples(root).keys()]).toEqual([
      'samples/shop-light.svg',
      'samples/shop-dark.svg',
    ]);
    rmSync(root, { recursive: true });
  });

  it('may be of a C4 diagram', () => {
    const root = mkdtempSync(join(tmpdir(), 'site-c4-'));
    mkdirSync(join(root, 'samples'));
    copyFileSync(
      join(repo, 'testdata/c4-diagram/container.c4.yaml'),
      join(root, 'samples/shop.c4.yaml'),
    );

    expect(readSamples(root)).toMatchObject([{ id: 'shop', kind: 'c4-diagram' }]);
    expect([...drawSamples(root).keys()]).toEqual([
      'samples/shop-light.svg',
      'samples/shop-dark.svg',
    ]);
    rmSync(root, { recursive: true });
  });

  it('may be a mind map', () => {
    const root = mkdtempSync(join(tmpdir(), 'site-mindmap-'));
    mkdirSync(join(root, 'samples'));
    copyFileSync(
      join(repo, 'testdata/mindmap/launch.mindmap.yaml'),
      join(root, 'samples/launch.mindmap.yaml'),
    );

    expect(readSamples(root)).toMatchObject([{ id: 'launch', kind: 'mindmap' }]);
    expect([...drawSamples(root).keys()]).toEqual([
      'samples/launch-light.svg',
      'samples/launch-dark.svg',
    ]);
    rmSync(root, { recursive: true });
  });

  it('may be a flowchart', () => {
    const root = mkdtempSync(join(tmpdir(), 'site-flowchart-'));
    mkdirSync(join(root, 'samples'));
    copyFileSync(
      join(repo, 'testdata/flowchart/shapes.flow.yaml'),
      join(root, 'samples/shapes.flow.yaml'),
    );

    expect(readSamples(root)).toMatchObject([{ id: 'shapes', kind: 'flowchart' }]);
    expect([...drawSamples(root).keys()]).toEqual([
      'samples/shapes-light.svg',
      'samples/shapes-dark.svg',
    ]);
    rmSync(root, { recursive: true });
  });

  it('may be a data flow diagram', () => {
    const root = mkdtempSync(join(tmpdir(), 'site-data-flow-'));
    mkdirSync(join(root, 'samples'));
    copyFileSync(
      join(repo, 'testdata/data-flow-diagram/shop.dfd.yaml'),
      join(root, 'samples/shop.dfd.yaml'),
    );

    expect(readSamples(root)).toMatchObject([{ id: 'shop', kind: 'data-flow-diagram' }]);
    expect([...drawSamples(root).keys()]).toEqual([
      'samples/shop-light.svg',
      'samples/shop-dark.svg',
    ]);
    rmSync(root, { recursive: true });
  });

  it('are drawn in light and dark', () => {
    expect([...drawSamples(repo).keys()]).toEqual(
      samples.flatMap(({ id }) => [`samples/${id}-light.svg`, `samples/${id}-dark.svg`]),
    );
  });
});
