import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { type DeploymentDiagram, parseDeploymentDiagram } from '@gravionlabs/cartouche-uml';
import { DocumentRegistry, type OpenDocument } from '../../documents/document-registry';
import { provideEditorKinds } from '../../documents/editor-kind';
import { Selection } from '../../documents/view-state';
import { HOST } from '../../host/host-token';
import { MemoryHost } from '../../host/memory-host';
import { Shell } from '../../shell/shell';
import { deploymentDiagramEditor } from './deployment-diagram-editor';

// jsdom has no ResizeObserver; f-flow uses it to track node sizes.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

const SAMPLE = `kind: deployment-diagram
version: 1
name: Shop
elements:
  - id: cluster
    name: Cluster
    stereotype: environment
  - id: server
    name: Server
    stereotype: device
  - id: orders
    type: artifact
    name: orders.jar
    parent: cluster
  - id: web
    type: artifact
    name: web.war
relations:
  - id: path
    kind: communication-path
    from: cluster
    to: server
    label: HTTP
  - id: depends
    kind: depends-on
    from: web
    to: orders
`;

describe('deployment diagram inspector', () => {
  let element: HTMLElement;
  let document_: OpenDocument;

  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
    await TestBed.inject(ApplicationRef).whenStable();
  };

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: HOST, useValue: new MemoryHost() },
        provideEditorKinds(deploymentDiagramEditor),
      ],
    });
    element = TestBed.createComponent(Shell).nativeElement;
    // In the page, so that fields can have the focus.
    document.body.append(element);
    await deploymentDiagramEditor.load();
    document_ = await TestBed.inject(DocumentRegistry).open(deploymentDiagramEditor, {
      model: parseDeploymentDiagram(SAMPLE),
      name: 'Shop',
    });
    await settle();
  });
  afterEach(() => element.remove());

  const model = () => document_.store.model() as DeploymentDiagram;
  const item = (id: string) => model().elements.find((e) => e.id === id)!;
  const relation = (id: string) => model().relations.find((r) => r.id === id)!;
  const select = async (id: string) => {
    document_.injector.get(Selection).set([id]);
    await settle();
  };
  const inspector = () => element.querySelector<HTMLElement>('cx-deployment-inspector')!;
  const field = (name: string) => inspector().querySelector<HTMLInputElement>(`[name="${name}"]`)!;
  const change = async (name: string, value: string) => {
    const input = field(name);
    input.value = value;
    input.dispatchEvent(new Event('change'));
    await settle();
  };
  const click = async (target: Element) => {
    (target as HTMLElement).click();
    await settle();
  };
  const options = (name: string) =>
    [...field(name).querySelectorAll('option')].map((o) => o.textContent!.trim());
  const disabled = (name: string) =>
    [...field(name).querySelectorAll('option')]
      .filter((o) => o.disabled)
      .map((o) => o.textContent!.trim());
  const announced = () => inspector().querySelector('.announcement')!.textContent!.trim();
  /** Each change can be taken back on its own. */
  const oneUndoStep = async (act: () => Promise<unknown>) => {
    const before = model();
    await act();
    const after = model();
    expect(after).not.toBe(before);
    document_.store.undo();
    expect(model()).toBe(before);
    document_.store.redo();
    expect(model()).toBe(after);
    await settle();
  };
  const red = () => inspector().querySelector('cx-color-swatches [aria-label="red"]')!;

  it('edits the name, stereotype, description, color and parent of a node', async () => {
    await select('server');
    await oneUndoStep(() => change('name', 'Host'));
    await oneUndoStep(() => change('stereotype', 'anything at all'));
    await oneUndoStep(() => change('description', 'Runs it.'));
    await oneUndoStep(() => click(red()));
    await oneUndoStep(() => change('parent', 'cluster'));
    expect(item('server')).toMatchObject({
      name: 'Host',
      stereotype: 'anything at all',
      description: 'Runs it.',
      color: 'red',
      parent: 'cluster',
    });

    await oneUndoStep(() => change('stereotype', ' '));
    expect(item('server').stereotype).toBeUndefined();
  });

  it('edits an artifact, which has no stereotype', async () => {
    await select('web');
    expect(field('stereotype')).toBeNull();
    await oneUndoStep(() => change('name', 'shop.war'));
    await oneUndoStep(() => change('description', 'Pages.'));
    await oneUndoStep(() => click(red()));
    await oneUndoStep(() => change('parent', 'server'));
    expect(item('web')).toMatchObject({
      name: 'shop.war',
      description: 'Pages.',
      color: 'red',
      parent: 'server',
    });
  });

  it('offers the stereotypes of the diagram', async () => {
    await select('server');
    const list = inspector().querySelector(`[id="${field('stereotype').getAttribute('list')}"]`)!;
    expect([...list.querySelectorAll('option')].map((o) => o.value)).toEqual([
      'device',
      'environment',
    ]);
  });

  it('keeps a name that is emptied', async () => {
    await select('server');
    const before = model();
    await change('name', ' ');
    expect(model()).toBe(before);
    expect(field('name').value).toBe('Server');
  });

  it('changes the type and announces what is removed with it', async () => {
    await select('server');
    await oneUndoStep(() => change('type', 'artifact'));
    expect(item('server')).toMatchObject({ type: 'artifact' });
    expect(item('server').stereotype).toBeUndefined();
    expect(model().relations.map(({ id }) => id)).toEqual(['depends']);
    expect(announced()).toBe('Server changed to artifact, removed its stereotype and 1 relation');
  });

  it('announces nothing for a change of type that removes nothing', async () => {
    document_.store.apply(() => ({ ...model(), relations: [] }));
    await select('web');
    await oneUndoStep(() => change('type', 'node'));
    expect(item('web').type).toBe('node');
    expect(announced()).toBe('');
  });

  it('does not offer a node with others inside to become an artifact', async () => {
    await select('cluster');
    expect(options('type')).toEqual(['Node', 'Artifact']);
    expect(disabled('type')).toEqual(['Artifact']);
    await select('server');
    expect(disabled('type')).toEqual([]);
  });

  it('edits the label of a relation', async () => {
    await select('path');
    await oneUndoStep(() => change('label', 'HTTPS'));
    expect(relation('path').label).toBe('HTTPS');
    await oneUndoStep(() => change('label', ''));
    expect(relation('path').label).toBeUndefined();
  });

  it('offers only kinds and ends that fit', async () => {
    await select('path');
    expect(options('from')).toEqual(['Cluster']);
    expect(options('to')).toEqual(['Server']);
    expect(options('kind')).toEqual(['Communication path']);

    await select('depends');
    expect(options('from')).toEqual(['web.war']);
    expect(options('to')).toEqual(['orders.jar']);
    expect(options('kind')).toEqual(['Dependency']);
  });

  it('changes the ends of a relation', async () => {
    document_.store.apply(() => ({
      ...model(),
      elements: [...model().elements, { id: 'db', type: 'node', name: 'Database' }],
    }));
    await select('path');
    await oneUndoStep(() => change('from', 'db'));
    await oneUndoStep(() => change('to', 'cluster'));
    expect(relation('path')).toMatchObject({ from: 'db', to: 'cluster' });
  });

  it('shows what does not fit in a file, and lets ends and kind be repaired', async () => {
    document_.store.apply(() => ({
      ...model(),
      relations: [{ id: 'broken', kind: 'communication-path', from: 'web', to: 'orders' }],
    }));
    await select('broken');
    expect(field('from').value).toBe('web');
    expect(disabled('from')).toEqual(['web.war']);
    await oneUndoStep(() => change('kind', 'depends-on'));
    expect(relation('broken').kind).toBe('depends-on');
    expect(disabled('from')).toEqual([]);
  });

  it('edits the name and description of the diagram', async () => {
    const card = () => element.querySelector('cx-diagram-details')!;
    const detail = async (selector: string, value: string) => {
      const input = card().querySelector<HTMLInputElement>(selector)!;
      input.value = value;
      input.dispatchEvent(new Event('change'));
      await settle();
    };
    await click(card().querySelector('.toggle')!);
    await oneUndoStep(() => detail('.name', 'Store'));
    await oneUndoStep(() => detail('textarea', 'Where it runs.'));
    expect(model()).toMatchObject({ name: 'Store', description: 'Where it runs.' });
  });

  it('selects the element of a problem', async () => {
    document_.store.apply(() => ({
      ...model(),
      relations: [{ id: 'broken', kind: 'communication-path', from: 'web', to: 'server' }],
    }));
    await settle();
    await click(element.querySelector('[data-action=problems]')!);
    await click(element.querySelector('cx-problems-menu .finding')!);
    expect(document_.injector.get(Selection).ids()).toEqual(['broken']);
    expect(field('kind')).not.toBeNull();
  });

  it('keeps the focus while typing and choosing', async () => {
    for (const [id, name, value] of [
      ['server', 'name', 'a'],
      ['server', 'stereotype', 'b'],
      ['server', 'description', 'c'],
      ['server', 'type', 'artifact'],
      ['path', 'label', 'd'],
    ] as const) {
      await select(id);
      if (id === 'path' && item('server').type !== 'node') {
        document_.store.undo();
        await settle();
      }
      const input = field(name);
      input.focus();
      await change(name, value);
      expect(field(name)).toBe(input);
      expect(document.activeElement).toBe(input);
    }
  });

  it('leaves fields nobody typed in as they are', async () => {
    document_.store.apply(() => ({
      ...model(),
      elements: model().elements.map((e) =>
        e.id === 'server' ? { ...e, description: 'Two\nlines.\n' } : e,
      ),
    }));
    await select('server');
    const before = model();
    // As saving with the keyboard does.
    for (const name of ['name', 'stereotype', 'description']) {
      field(name).dispatchEvent(new Event('change'));
    }
    await settle();
    expect(model()).toBe(before);
  });
});
