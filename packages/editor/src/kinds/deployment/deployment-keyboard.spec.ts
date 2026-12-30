import { ApplicationRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import {
  type DeploymentDiagram,
  layoutDeploymentDiagram,
  parseDeploymentDiagram,
} from '@gravionlabs/cartouche-uml';
import { Canvas } from '../../canvas/canvas';
import { GridPreference } from '../../canvas/grid-preference';
import { DocumentRegistry, type OpenDocument } from '../../documents/document-registry';
import { provideEditorKinds } from '../../documents/editor-kind';
import { Selection } from '../../documents/view-state';
import { HOST } from '../../host/host-token';
import { MemoryHost } from '../../host/memory-host';
import { Shell } from '../../shell/shell';
import { deploymentDiagramEditor } from './deployment-diagram-editor';
import { DEPLOYMENT_SHORTCUTS } from './deployment-shortcuts';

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
  - id: server
    name: Server
    stereotype: device
    parent: cluster
    position: { x: 40, y: 120 }
  - id: orders
    type: artifact
    name: orders.jar
    parent: cluster
    position: { x: 360, y: 120 }
  - { id: database, name: Database, position: { x: 800, y: 120 } }
  - { id: config, type: artifact, name: orders.yaml, position: { x: 800, y: 400 } }
relations:
  - { id: reads, kind: depends-on, from: orders, to: config, label: YAML }
  - { id: tcp, kind: communication-path, from: server, to: database }
`;

describe('deployment diagram editor with the keyboard', () => {
  let fixture: ComponentFixture<Shell>;
  let element: HTMLElement;
  let registry: DocumentRegistry;
  let document_: OpenDocument;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: HOST, useValue: new MemoryHost() },
        provideEditorKinds(deploymentDiagramEditor),
      ],
    });
    registry = TestBed.inject(DocumentRegistry);
    fixture = TestBed.createComponent(Shell);
    element = fixture.nativeElement;
    // The focus and the keys of the document only work in a page.
    document.body.appendChild(element);
    await settle();
    document_ = await registry.open(deploymentDiagramEditor, {
      model: parseDeploymentDiagram(SAMPLE),
      name: 'Shop',
    });
    await settle();
    const canvas = fixture.debugElement.query(By.directive(Canvas)).componentInstance as Canvas;
    await rendered(canvas);
    await settle();
    flow().focus();
  });

  afterEach(() => element.remove());

  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
    await TestBed.inject(ApplicationRef).whenStable();
  };
  /** On a busy machine f-flow takes longer than `settle`; before that it takes no input. */
  const rendered = (canvas: Canvas) =>
    vi.waitFor(() => expect(canvas['rendered']()).toBe(true), { timeout: 4000 });
  const flow = () => element.querySelector<HTMLElement>('f-flow')!;
  const press = async (key: string, init: KeyboardEventInit = {}, on: Element = flow()) => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
    on.dispatchEvent(event);
    await settle();
    return event.defaultPrevented;
  };
  /** As the browser sends it; `text` is what the clipboard holds. */
  const clipboard = async (type: 'copy' | 'cut' | 'paste', text = '') => {
    let data = text;
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', {
      value: { getData: () => data, setData: (_: string, value: string) => (data = value) },
    });
    document.body.dispatchEvent(event);
    await settle();
    return data;
  };
  const alt = (key: string) => press(key, { altKey: true, code: key });
  const model = () => document_.store.model() as DeploymentDiagram;
  const ids = () => model().elements.map((e) => e.id);
  const of = (id: string) => model().elements.find((e) => e.id === id)!;
  const selection = () => document_.injector.get(Selection);
  const select = async (...chosen: string[]) => {
    selection().set(chosen);
    await settle();
  };
  const rect = (id: string) => layoutDeploymentDiagram(model()).elements.get(id)!;
  const field = () => element.querySelector<HTMLTextAreaElement>('textarea.rename')!;
  const said = () =>
    element.querySelector('cx-deployment-canvas [role=status]')!.textContent?.trim();
  const canvasSaid = () =>
    [...document.body.querySelectorAll(':scope > [aria-live]')].map((e) => e.textContent).join('');
  /** The field of a new state opens some frames later, after the flow has sorted it in. */
  const naming = () => vi.waitFor(() => expect(document.activeElement).toBe(field() ?? 'field'));
  const type = async (name: string, key = 'Enter') => {
    field().value = name;
    await press(key, {}, field());
  };

  it.each([
    ['database', 'node', 'Node', 'Database'],
    ['config', 'artifact', 'Artifact', 'orders.yaml'],
  ])('adds beside %s with N an element of its type, named in one undo step', async (...row) => {
    const [beside, kind, word, other] = row;
    const before = model();
    await select(beside);

    await press('n');
    await naming();

    const added = model().elements.at(-1)!;
    expect(added).toMatchObject({ type: kind, name: word });
    expect(added.parent).toBeUndefined();
    expect(said()).toBe(`${word} added beside ${other}. Type its name, then press Enter.`);

    await type('Gateway');

    expect(model().elements.at(-1)!.name).toBe('Gateway');
    expect(document.activeElement).toBe(flow());
    expect(selection().ids()).toEqual([added.id]);
    document_.store.undo();
    expect(model()).toBe(before);
  });

  it('adds beside an element in a node into the same one', async () => {
    await select('orders');
    await press('n');
    await naming();
    await type('x', 'Escape');

    expect(model().elements.at(-1)).toMatchObject({ type: 'artifact', parent: 'cluster' });
  });

  it('adds nothing with N without one selected element or when locked', async () => {
    const before = model();
    for (const chosen of [[], ['reads'], ['database', 'orders']]) {
      await select(...chosen);
      await press('n');
    }
    await select('database');
    const unlock = document_.store.lock();
    await press('n');
    unlock();

    expect(model()).toBe(before);
  });

  it('draws a relation with C and Enter, and announces it', async () => {
    await select('database');

    await press('c');
    expect(canvasSaid()).toContain('target');
    await press('Enter');

    expect(model().relations).toHaveLength(3);
    const added = model().relations.at(-1)!;
    expect(added).toMatchObject({ kind: 'communication-path', from: 'database' });
    expect(selection().ids()).toEqual([added.id]);
    expect(said()).toMatch(/^Communication path from Database to .+ added$/);
  });

  it.each([
    ['reads', 'JSON'],
    ['tcp', 'TCP'],
  ])('edits the label of the relation %s with Enter', async (id, label) => {
    await select(id);

    await press('Enter');
    await vi.waitFor(() => expect(element.querySelector('textarea.rename')).not.toBeNull());
    await type(label);

    expect(model().relations.find((r) => r.id === id)!.label).toBe(label);
  });

  it('renames with F2 and deletes with Delete, a node with what lies in it', async () => {
    await select('database');
    await press('F2');
    await naming();
    await type('Store');
    expect(of('database').name).toBe('Store');

    await select('cluster');
    await press('Delete');

    expect(ids()).toEqual(['database', 'config']);
    expect(model().relations).toEqual([]);
  });

  it('copies a node with what is inside and the relations between, and pastes them', async () => {
    await select('cluster', 'config');

    const text = await clipboard('copy');
    expect(said()).toBe('Copied 2 nodes and 2 artifacts');
    expect(text).toContain('kind: deployment-diagram');
    await clipboard('paste', text);

    expect(ids()).toHaveLength(9);
    const [cluster, server, orders, config] = selection().ids();
    expect(of(server!).parent).toBe(cluster);
    expect(of(orders!).parent).toBe(cluster);
    expect(model().relations.at(-1)).toMatchObject({ from: orders, to: config });
    expect(said()).toBe('Pasted 2 nodes and 2 artifacts');
    document_.store.undo();
    expect(ids()).toEqual(['cluster', 'server', 'orders', 'database', 'config']);
  });

  it('cuts and duplicates elements', async () => {
    await select('config');
    expect(await press('d', { ctrlKey: true })).toBe(true);
    expect(ids()).toHaveLength(6);
    expect(said()).toBe('Duplicated 1 artifact');

    await select('cluster');
    const text = await clipboard('cut');
    expect(ids().slice(0, 2)).toEqual(['database', 'config']);
    expect(ids()).toHaveLength(3);
    expect(said()).toBe('Cut 2 nodes and 1 artifact');
    await clipboard('paste', text);
    expect(ids()).toHaveLength(6);
    const named = (name: string) => model().elements.find((e) => e.name === name)!;
    expect(named('orders.jar').parent).toBe(named('Cluster').id);
  });

  it('says why a diagram of another kind is not pasted', async () => {
    const before = model();

    await clipboard('paste', 'kind: class-diagram\nversion: 1\nname: Other\n');

    expect(model()).toBe(before);
    expect(document_.store.notice()).toContain('Nothing was pasted.');
  });

  it.each([
    ['serv', 'server'],
    ['device', 'server'],
    ['yaml', 'config'],
  ])('finds "%s", selects it and brings it into view', async (query, id) => {
    const canvas = fixture.debugElement.query(By.directive(Canvas)).componentInstance as Canvas;
    const reveal = vi.spyOn(canvas, 'reveal');
    element.querySelector<HTMLElement>('[data-action=find]')!.click();
    await settle();
    const input = element.querySelector<HTMLInputElement>('cx-find input')!;
    input.value = query;
    input.dispatchEvent(new Event('input'));
    await settle();
    await press('Enter', {}, input);

    expect(selection().ids()).toEqual([id]);
    // It comes with the frames after the selection, which a busy machine draws later than `settle`.
    await vi.waitFor(() => expect(reveal).toHaveBeenCalled(), { timeout: 4000 });
  });

  const step = () => TestBed.inject(GridPreference).gap();
  const corners = (...chosen: string[]) => chosen.map((id) => [rect(id).x, rect(id).y]);

  it('moves the selected elements with Alt and an arrow, each press its own step of undo', async () => {
    const before = model();
    const moved = ['cluster', 'database', 'server', 'orders'];
    const from = corners(...moved);
    const by = (x: number) => from.map(([left, top]) => [left! + x, top]);
    await select('cluster', 'database');

    await alt('ArrowRight');
    const once = model();
    expect(corners(...moved)).toEqual(by(step()));
    expect(said()).toBe('2 elements moved right');

    await alt('ArrowRight');
    expect(corners(...moved)).toEqual(by(2 * step()));

    document_.store.undo();
    expect(model()).toBe(once);
    document_.store.undo();
    expect(model()).toBe(before);
  });

  it('moves one of the elements up, down and left, and names it', async () => {
    const [[x, y]] = corners('database') as [[number, number]];
    await select('database');

    await alt('ArrowDown');
    expect(corners('database')).toEqual([[x, y + step()]]);
    expect(said()).toBe('Database moved down');
    await alt('ArrowLeft');
    expect(corners('database')).toEqual([[x - step(), y + step()]]);
    await alt('ArrowUp');
    expect(corners('database')).toEqual([[x - step(), y]]);
    expect(said()).toBe('Database moved up');
  });

  it('moves nothing with Alt and an arrow without a selection or when locked', async () => {
    const before = model();
    await alt('ArrowRight');
    await select('reads');
    await alt('ArrowRight');
    await select('database');
    const unlock = document_.store.lock();
    await alt('ArrowRight');
    unlock();

    expect(model()).toBe(before);
    expect(said()).toBe('');
  });

  it('moves what lies inside a selected holder once, also when it is selected too', async () => {
    const from = corners('server', 'orders');
    await select('cluster', 'server');

    await alt('ArrowDown');

    expect(corners('server', 'orders')).toEqual(from.map(([x, y]) => [x, y! + step()]));
  });

  it('lists the shortcuts of deployment diagrams with the shared ones', async () => {
    await press('?');

    const names = [...element.querySelectorAll('cx-shortcuts-dialog td')].map((e) => e.textContent);
    expect(names).toEqual(
      expect.arrayContaining([
        'Select the nearest element',
        ...DEPLOYMENT_SHORTCUTS.map((s) => s.name),
      ]),
    );
    expect(names.join()).not.toContain('component');
  });
});
