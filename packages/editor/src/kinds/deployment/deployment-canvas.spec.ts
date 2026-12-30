import { ApplicationRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import {
  type DeploymentDiagram,
  deploymentDiagramKind,
  drawDeploymentRelations,
  layoutDeploymentDiagram,
  parseDeploymentDiagram,
} from '@gravionlabs/cartouche-uml';
import { Canvas } from '../../canvas/canvas';
import { DocumentRegistry, type OpenDocument } from '../../documents/document-registry';
import { provideEditorKinds } from '../../documents/editor-kind';
import { Selection } from '../../documents/view-state';
import { HOST } from '../../host/host-token';
import { MemoryHost } from '../../host/memory-host';
import { DocumentFiles } from '../../shell/document-files';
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
    stereotype: execution environment
  - id: worker
    name: Worker
    color: blue
    parent: cluster
  - id: orders
    type: artifact
    name: orders.jar
    parent: worker
  - id: config
    type: artifact
    name: orders.yaml
    parent: worker
  - id: database
    name: Database
    stereotype: device
  - id: notes
    type: artifact
    name: notes.txt
relations:
  - id: stores
    kind: communication-path
    from: worker
    to: database
    label: TCP
  - id: reads
    kind: depends-on
    from: orders
    to: config
`;

describe('deployment diagram editor', () => {
  let fixture: ComponentFixture<Shell>;
  let element: HTMLElement;
  let registry: DocumentRegistry;
  let host: MemoryHost;

  beforeEach(async () => {
    host = new MemoryHost();
    TestBed.configureTestingModule({
      providers: [{ provide: HOST, useValue: host }, provideEditorKinds(deploymentDiagramEditor)],
    });
    registry = TestBed.inject(DocumentRegistry);
    fixture = TestBed.createComponent(Shell);
    element = fixture.nativeElement;
    await settle();
  });

  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
    await TestBed.inject(ApplicationRef).whenStable();
  };
  /** On a busy machine f-flow takes longer than `settle`; before that it takes no input. */
  const until = (check: () => void) => vi.waitFor(check, { timeout: 4000 });
  async function open(
    model: DeploymentDiagram = parseDeploymentDiagram(SAMPLE),
  ): Promise<OpenDocument> {
    const document = await registry.open(deploymentDiagramEditor, { model, name: 'Shop' });
    await settle();
    await until(() => expect(canvas()['rendered']()).toBe(true));
    await settle();
    return document;
  }
  const canvas = () => fixture.debugElement.query(By.directive(Canvas)).componentInstance as Canvas;
  const model = (document: OpenDocument) => document.store.model() as DeploymentDiagram;
  const elementOf = (document: OpenDocument, id: string) =>
    model(document).elements.find((e) => e.id === id);
  const layout = (document: OpenDocument) => layoutDeploymentDiagram(model(document)).elements;
  const named = (label: string) =>
    element.querySelector<HTMLElement>(`[aria-label^="${label}"]:is(.f-node, .f-group)`)!;
  const click = async (selector: string) => {
    element.querySelector<HTMLElement>(selector)!.click();
    await settle();
  };
  const select = async (document: OpenDocument, ...ids: string[]) => {
    document.injector.get(Selection).set(ids);
    await settle();
  };
  const press = async (target: Element, key: string) => {
    target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    await settle();
  };
  const heading = () =>
    [...element.querySelectorAll('cx-deployment-inspector .heading > *')].map((e) =>
      e.textContent?.trim(),
    );

  it('loads its components only when a document is made', async () => {
    const module = await deploymentDiagramEditor.load();
    const { id, label, filePatterns } = module.kind;

    expect(deploymentDiagramEditor).toMatchObject({ id, label, filePatterns });
    // Open offers a file to the importers only when the editor names its ending.
    expect(deploymentDiagramEditor.importPatterns).toEqual(
      module.kind.importers?.flatMap((importer) => importer.filePatterns),
    );
    expect(module.kind).toBe(deploymentDiagramKind);
  });

  it('shows what the SVG shows, at the same places, also inside other elements', async () => {
    await open();
    const diagram = parseDeploymentDiagram(SAMPLE);
    const { elements } = layoutDeploymentDiagram(diagram);
    const boxOf = (id: string) => {
      const { x, y, width, height } = elements.get(id)!;
      return { id, position: { x, y }, width, height };
    };

    expect(canvas().groups()).toMatchObject(['cluster', 'worker'].map(boxOf));
    expect(canvas().nodes()).toMatchObject(['orders', 'config', 'database', 'notes'].map(boxOf));
    expect(
      canvas()
        .nodes()
        .map(({ parentId }) => parentId),
    ).toEqual(['worker', 'worker', undefined, undefined]);
    const drawing = drawDeploymentRelations(diagram, layoutDeploymentDiagram(diagram));
    expect(
      canvas()
        .connections()
        .map(({ path, dashed }) => [path, !!dashed]),
    ).toEqual(drawing.relations.map(({ relation, points }) => [points, relation.id === 'reads']));
    expect(
      canvas()
        .connections()
        .flatMap(({ texts }) => texts!.map(({ text, position }) => [text, position])),
    ).toEqual(drawing.texts.map(({ text, x, y }) => [text, { x, y }]));
    expect(element.querySelectorAll('.element-node .node-box')).toHaveLength(3);
    expect(element.querySelectorAll('.element-artifact .document-symbol')).toHaveLength(3);
    expect(element.querySelectorAll('.element-shape.holds .rule')).toHaveLength(2);
    expect(named('Node Database, «device»').textContent).toContain('«device»');
    expect(named('Artifact orders.jar').textContent).toContain('«artifact»');
  });

  it('changes nothing by opening', async () => {
    const document = await open();

    expect(document.store.canUndo()).toBe(false);
    expect(model(document)).toEqual(parseDeploymentDiagram(SAMPLE));
  });

  it('saves a new diagram with the ending of the kind', async () => {
    const document = await open(deploymentDiagramKind.create('New'));

    await TestBed.inject(DocumentFiles).saveAs(document);

    expect(host.readFile('Shop.uml.yaml')).toContain('kind: deployment-diagram');
  });

  it('adds a node and an artifact, selects and deletes them', async () => {
    const document = await open(deploymentDiagramKind.create('New'));
    await click('cx-deployment-canvas .empty-diagram button');
    await click('[data-action=add-artifact]');
    await click('[data-action=add-node]');

    expect(model(document).elements.map(({ type, name }) => [type, name])).toEqual([
      ['node', 'Node'],
      ['artifact', 'Artifact'],
      ['node', 'Node2'],
    ]);
    expect(document.injector.get(Selection).ids()).toEqual(['node2']);
    expect(heading()).toEqual(['Node', 'Node2']);

    canvas().deleteRequested.emit(['node2', 'artifact']);
    await settle();

    expect(model(document).elements.map(({ id }) => id)).toEqual(['node']);
    expect(document.injector.get(Selection).ids()).toEqual([]);
  });

  it('deletes a node with what lies in it from the toolbar, as one undo step', async () => {
    const document = await open();
    await select(document, 'cluster');
    await click('[data-action=delete]');

    expect(model(document).elements.map(({ id }) => id)).toEqual(['database', 'notes']);
    expect(model(document).relations).toEqual([]);
    document.store.undo();
    expect(model(document)).toEqual(parseDeploymentDiagram(SAMPLE));
  });

  it('moves what lies in a node with it, as one undo step', async () => {
    const document = await open();
    const before = layout(document);
    const { x, y } = before.get('cluster')!;
    canvas().moved.emit([{ id: 'cluster', position: { x: x + 300, y: y + 20 } }]);
    await settle();

    for (const id of ['cluster', 'worker', 'orders', 'config']) {
      expect(layout(document).get(id)).toMatchObject({
        x: before.get(id)!.x + 300,
        y: before.get(id)!.y + 20,
      });
    }
    document.store.undo();
    expect(model(document)).toEqual(parseDeploymentDiagram(SAMPLE));
  });

  it('keeps the parent of an element that is moved without a pointer', async () => {
    const document = await open();
    const { x, y } = layout(document).get('orders')!;
    canvas().moved.emit([{ id: 'orders', position: { x, y: y + 10 } }]);
    await settle();

    expect(elementOf(document, 'orders')?.parent).toBe('worker');
  });

  const spoken = () => element.querySelector('cx-deployment-canvas .announcement')!.textContent;
  const inside = (document: OpenDocument, id: string) => {
    const { x, y, width, height } = layout(document).get(id)!;
    return { x: x + width / 2, y: y + height / 2 };
  };
  const marked = () =>
    [...element.querySelectorAll('.drop-target .name')].map((e) => e.textContent);
  const drop = async (ids: readonly string[], at: { x: number; y: number }) => {
    canvas().moved.emit(ids.map((id) => ({ id, position: at, at })));
    await settle();
  };

  it('marks an empty node and drops into it as one step', async () => {
    const document = await open();
    const before = model(document);
    const at = inside(document, 'database');

    canvas().draggedOver.emit({ ids: ['notes'], at });
    await settle();
    expect(marked()).toEqual(['Database']);
    canvas().draggedOver.emit(undefined);
    await settle();
    expect(marked()).toEqual([]);

    await drop(['notes'], at);
    expect(elementOf(document, 'notes')?.parent).toBe('database');
    expect(model(document).relations).toEqual(before.relations);
    expect(spoken()).toBe('notes.txt moved into Database');
    document.store.undo();
    expect(model(document)).toBe(before);
    expect(document.store.canUndo()).toBe(false);
  });

  it('marks no artifact, nor a node itself or one inside it', async () => {
    const document = await open();

    for (const [dragged, over] of [
      ['database', 'notes'],
      ['cluster', 'worker'],
      ['worker', 'worker'],
    ] as const) {
      canvas().draggedOver.emit({ ids: [dragged], at: inside(document, over) });
      await settle();
      expect(marked()).toEqual([]);
    }
    await drop(['cluster'], inside(document, 'worker'));
    expect(elementOf(document, 'cluster')?.parent).toBeUndefined();
    await drop(['database'], inside(document, 'notes'));
    expect(elementOf(document, 'database')?.parent).toBeUndefined();
  });

  it('takes several elements out together, keeps the relations and the rest in place', async () => {
    const document = await open();
    const before = model(document);
    const places = layout(document);
    const cluster = places.get('cluster')!;

    await drop(['orders', 'config'], { x: cluster.x, y: cluster.y + cluster.height + 400 });

    expect(['orders', 'config'].map((id) => elementOf(document, id)?.parent)).toEqual([
      undefined,
      undefined,
    ]);
    expect(model(document).relations).toEqual(before.relations);
    for (const id of ['database', 'notes']) {
      expect(layout(document).get(id)).toEqual(places.get(id));
    }
    // The node that is left empty shrinks.
    expect(layout(document).get('worker')!.height).toBeLessThan(places.get('worker')!.height);
    document.store.undo();
    expect(model(document)).toBe(before);
  });

  it('marks and drops nothing in a locked document', async () => {
    const document = await open();
    const before = model(document);
    const at = inside(document, 'database');
    document.store.lock();

    canvas().draggedOver.emit({ ids: ['notes'], at });
    await settle();
    expect(marked()).toEqual([]);
    await drop(['notes'], at);

    expect(model(document)).toBe(before);
    expect(spoken()).toBe('');
  });

  it('puts elements into nodes and out again from the inspector', async () => {
    const document = await open();
    const list = () =>
      element.querySelector<HTMLSelectElement>('cx-deployment-inspector [name=parent]')!;
    const options = () => [...list().options].map((o) => o.textContent!.trim());
    const said = () => element.querySelector('cx-deployment-inspector .announcement')!.textContent;

    await select(document, 'cluster');
    expect(options()).toEqual(['None', 'Database']);

    await select(document, 'notes');
    expect(options()).toEqual(['None', 'Cluster', 'Worker', 'Database']);
    list().value = 'database';
    list().dispatchEvent(new Event('change'));
    await settle();
    expect(elementOf(document, 'notes')?.parent).toBe('database');
    expect(said()).toBe('notes.txt moved into Database');

    await select(document, 'notes', 'orders');
    expect(options()).toEqual(['Different parents', 'No parent', 'Cluster', 'Worker', 'Database']);
    list().value = '';
    await click('[data-action=move-into]');
    expect(['notes', 'orders'].map((id) => elementOf(document, id)?.parent)).toEqual([
      undefined,
      undefined,
    ]);
    expect(said()).toBe('orders.jar and notes.txt moved out of Worker and Database');
    expect(model(document).relations).toHaveLength(2);
    document.store.undo();
    expect(['notes', 'orders'].map((id) => elementOf(document, id)?.parent)).toEqual([
      'database',
      'worker',
    ]);
  });

  it('renames a node and an artifact in place, also a node with others inside', async () => {
    const document = await open();
    for (const [id, label] of [
      ['cluster', 'Node Cluster'],
      ['database', 'Node Database'],
      ['orders', 'Artifact orders.jar'],
    ] as const) {
      await select(document, id);
      await press(named(label), 'F2');
      const field = await vi.waitFor(() => {
        const found = element.querySelector<HTMLTextAreaElement>('cx-deployment-canvas .rename')!;
        expect(found).not.toBeNull();
        return found;
      });
      field.value = `${id} renamed`;
      await press(field, 'Enter');

      expect(elementOf(document, id)?.name).toBe(`${id} renamed`);
    }
  });

  it('renames in the inspector and keeps a name that was emptied', async () => {
    const document = await open();
    await select(document, 'notes');
    const field = () =>
      element.querySelector<HTMLInputElement>('cx-deployment-inspector [name=name]')!;
    const type = async (value: string) => {
      field().value = value;
      field().dispatchEvent(new Event('change'));
      await settle();
    };

    await type('readme.txt');
    expect(elementOf(document, 'notes')?.name).toBe('readme.txt');
    await type('  ');
    expect(elementOf(document, 'notes')?.name).toBe('readme.txt');
    expect(field().value).toBe('readme.txt');
  });

  it('selects a relation, names it in the inspector and deletes it', async () => {
    const document = await open();
    await select(document, 'reads');

    expect(heading()).toEqual(['Dependency', 'orders.jar → orders.yaml']);

    await click('cx-deployment-inspector .footer button');

    expect(model(document).relations.map(({ id }) => id)).toEqual(['stores']);
  });

  it('deletes a selected relation with the keyboard', async () => {
    const document = await open();
    await select(document, 'stores');
    await press(element.querySelector('f-flow')!, 'Delete');

    expect(model(document).relations.map(({ id }) => id)).toEqual(['reads']);
  });

  const connect = async (sourceId: string, targetId: string) => {
    canvas().connectRequested.emit({ sourceId, targetId });
    await settle();
  };
  const relink = async (id: string, sourceId: string, targetId: string) => {
    canvas().relinked.emit({ id, sourceId, targetId });
    await settle();
  };

  it.each([
    ['communication-path', 'Communication path', 'database', 'cluster', 'Database to Cluster'],
    ['depends-on', 'Dependency', 'notes', 'orders', 'notes.txt to orders.jar'],
  ])('adds a %s without a question, in one step', async (kind, name, from, to, ends) => {
    const document = await open();
    const before = model(document);

    await connect(from, to);

    const added = model(document).relations.at(-1)!;
    expect(model(document).relations).toHaveLength(3);
    expect(added).toMatchObject({ kind, from, to });
    expect(document.injector.get(Selection).ids()).toEqual([added.id]);
    expect(spoken()).toContain(`${name} from ${ends} added`);
    expect(element.querySelector('cx-relation-choice')).toBeNull();
    document.store.undo();
    expect(model(document)).toBe(before);
    expect(document.store.canUndo()).toBe(false);
  });

  it.each([
    ['node', 'artifact', 'database', 'notes', 'No relation between Database and notes.txt'],
    ['artifact', 'node', 'notes', 'database', 'No relation between notes.txt and Database'],
    ['node', 'itself', 'database', 'database', 'Database cannot be related to itself'],
    ['artifact', 'itself', 'notes', 'notes', 'notes.txt cannot be related to itself'],
  ])('adds nothing for a line from a %s to %s and says why', async (_, __, from, to, why) => {
    const document = await open();

    await connect(from, to);

    expect(document.store.canUndo()).toBe(false);
    expect(spoken()).toContain(why);
  });

  it('moves an end of a relation in one step, only where its kind allows it', async () => {
    const document = await open();
    const before = model(document);

    await relink('stores', 'worker', 'notes');
    expect(model(document)).toBe(before);
    expect(spoken()).toContain('Communication path cannot lead from Worker to notes.txt');
    await relink('reads', 'database', 'config');
    expect(model(document)).toBe(before);
    expect(spoken()).toContain('Dependency cannot lead from Database to orders.yaml');

    await relink('stores', 'cluster', 'database');
    expect(model(document).relations[0]).toMatchObject({ from: 'cluster', to: 'database' });
    document.store.undo();
    expect(model(document)).toBe(before);
  });

  it('draws and moves nothing in a locked document', async () => {
    const document = await open();
    const before = model(document);
    document.store.lock();

    await connect('database', 'cluster');
    await relink('stores', 'cluster', 'database');

    expect(model(document)).toBe(before);
    expect(spoken()).toBe('');
  });

  it('explains the two kinds of lines in a legend', async () => {
    await open();

    expect(
      [...element.querySelectorAll('cx-relation-legend li')].map((li) => li.textContent?.trim()),
    ).toEqual(['Communication path', 'Dependency']);
  });

  it('has no legend without a relation', async () => {
    await open({ ...parseDeploymentDiagram(SAMPLE), relations: [] });

    expect(element.querySelector('cx-relation-legend')).toBeNull();
  });

  it('shows the name of the diagram or of the selection in the inspector', async () => {
    const document = await open();

    expect(heading()).toEqual(['Diagram', 'Shop']);

    await select(document, 'orders', 'config');
    expect(heading()).toEqual(['Selection', '2 elements']);
  });

  it('aligns the selected elements, lays out anew and changes the direction', async () => {
    const document = await open();
    await select(document, 'database', 'notes');
    document.layout!.arrange!.align('left');
    await settle();
    expect(layout(document).get('notes')!.x).toBe(layout(document).get('database')!.x);

    await click('[data-action=layout]');
    await click('[data-layout=anew]');
    expect(model(document).elements.some((e) => e.position)).toBe(false);

    await click('[data-action=layout]');
    await click('[data-direction=left-right]');
    expect(model(document).direction).toBe('left-right');
  });

  it('marks an element with a finding', async () => {
    const diagram = parseDeploymentDiagram(SAMPLE);
    await open({
      ...diagram,
      relations: [{ id: 'wrong', kind: 'depends-on', from: 'database', to: 'notes' }],
    });

    await until(() =>
      expect(
        element.querySelector('.f-connection[data-cx-id="wrong"]')!.getAttribute('data-severity'),
      ).toBe('error'),
    );
  });
});
