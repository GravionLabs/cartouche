// The element added where a line was let go on the empty canvas, in the kinds whose elements lie in
// others.
import { ApplicationRef } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { type C4Diagram, layoutC4Diagram, parseC4Diagram } from '@gravionlabs/cartouche-c4';
import {
  type ComponentDiagram,
  type DeploymentDiagram,
  layoutComponentDiagram,
  parseComponentDiagram,
  parseDeploymentDiagram,
  parseUseCaseDiagram,
  type UseCaseDiagram,
} from '@gravionlabs/cartouche-uml';
import { Canvas } from '../canvas/canvas';
import { GridPreference } from '../canvas/grid-preference';
import { ViewMode } from '../canvas/view-mode';
import { DocumentRegistry, type OpenDocument } from '../documents/document-registry';
import { type DiagramEditorKind, provideEditorKinds } from '../documents/editor-kind';
import { Selection } from '../documents/view-state';
import { HOST } from '../host/host-token';
import { MemoryHost } from '../host/memory-host';
import { Shell } from '../shell/shell';
import { c4DiagramEditor } from './c4/c4-diagram-editor';
import { componentDiagramEditor } from './component/component-diagram-editor';
import { COMPONENT_NEXT } from './component/component-changes';
import { deploymentDiagramEditor } from './deployment/deployment-diagram-editor';
import { addedNext, nextTypesOf } from './next-changes';
import { USE_CASE_NEXT } from './use-case/use-case-changes';
import { useCaseDiagramEditor } from './use-case/use-case-diagram-editor';

// jsdom has no ResizeObserver; f-flow uses it to track node sizes.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

const COMPONENT = `kind: component-diagram
version: 1
name: Shop
elements:
  - { id: web, name: Web }
  - { id: api, type: interface, name: Orders API }
  - { id: shop, type: package, name: Shop }
  - { id: cart, name: Cart, parent: shop }
relations: []
`;

const USE_CASE = `kind: use-case-diagram
version: 1
name: Library
elements:
  - { id: member, type: actor, name: Member }
  - { id: borrow, name: Borrow }
  - { id: library, type: system, name: Library }
relations: []
`;

const DEPLOYMENT = `kind: deployment-diagram
version: 1
name: Hosting
elements:
  - { id: web, name: Web server }
  - { id: war, type: artifact, name: shop.war }
relations: []
`;

const C4 = `kind: c4-diagram
version: 1
name: Shop
elements:
  - { id: visitor, type: person, name: Visitor }
  - { id: shop, name: Shop }
  - { id: db, type: container, name: Database }
  - { id: zone, type: boundary, name: Zone }
  - { id: mail, name: Mail, parent: zone }
relations: []
`;

/** Far from everything that is drawn. */
const FREE = { x: 1500, y: 1500 };

let fixture: ComponentFixture<Shell>;
let element: HTMLElement;
let opened: OpenDocument;

const settle = async () => {
  await new Promise((resolve) => setTimeout(resolve, 50));
  await TestBed.inject(ApplicationRef).whenStable();
};
/** On a busy machine f-flow takes longer than `settle`; before that it takes no input. */
const until = (check: () => void) => vi.waitFor(check, { timeout: 4000 });
const canvas = () => fixture.debugElement.query(By.directive(Canvas)).componentInstance as Canvas;
const said = () => element.querySelector('.announcement')!.textContent;
const entries = () => [...document.querySelectorAll<HTMLElement>('.hx-menu-item')];
const offered = () => entries().map((entry) => entry.textContent!.trim());
const field = (label = 'Name') =>
  element.querySelector<HTMLTextAreaElement>(`textarea.rename[aria-label="${label}"]`);
const dialog = () => element.querySelector('cx-relation-choice dialog');
const kinds = () => [...element.querySelectorAll<HTMLElement>('cx-relation-choice .kind')];

async function open<M>(kind: DiagramEditorKind<M>, model: M): Promise<void> {
  TestBed.configureTestingModule({
    providers: [{ provide: HOST, useValue: new MemoryHost() }, provideEditorKinds(kind)],
  });
  fixture = TestBed.createComponent(Shell);
  element = fixture.nativeElement;
  // The focus only works in a page.
  document.body.append(element);
  await settle();
  opened = await TestBed.inject(DocumentRegistry).open(kind, { model, name: 'Shop' });
  await settle();
  await until(() => expect(canvas().shown()).toBe(true));
  await settle();
}

afterEach(() => {
  fixture?.destroy();
  element?.remove();
});

async function letGo(sourceId: string, at = FREE): Promise<void> {
  canvas().lineLetGo.emit({ sourceId, at, point: { x: 100, y: 100 } });
  await settle();
}

async function choose(label: string): Promise<void> {
  await until(() => expect(entries()).not.toEqual([]));
  entries()
    .find((entry) => entry.textContent!.trim() === label)!
    .click();
  await settle();
}

async function type(value: string, label = 'Name'): Promise<void> {
  await until(() => expect(document.activeElement).toBe(field(label) ?? 'field'));
  field(label)!.value = value;
  field(label)!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  await settle();
}

describe('a line let go on the empty canvas of a component diagram', () => {
  const model = () => opened.store.model() as ComponentDiagram;

  beforeEach(() => open(componentDiagramEditor, parseComponentDiagram(COMPONENT)));

  it('offers what may be related, adds after the dialog and is one step of undo', async () => {
    const before = model();

    await letGo('web');
    await until(() => expect(entries()).not.toEqual([]));
    expect(offered()).toEqual(['Component', 'Interface']);
    await choose('Interface');
    await until(() => expect(dialog()).not.toBeNull());
    expect(model()).toBe(before);
    kinds()
      .find((kind) => kind.dataset['kind'] === 'requires')!
      .click();
    await settle();

    const added = model().elements.at(-1)!;
    expect(added).toMatchObject({ type: 'interface', name: 'Interface' });
    expect(added.parent).toBeUndefined();
    expect(model().relations).toMatchObject([{ kind: 'requires', from: 'web', to: added.id }]);
    expect(opened.injector.get(Selection).ids()).toEqual([added.id]);
    expect(said()).toBe('Interface added after Web. Type its name, then press Enter.');

    await type('Cart API');
    expect(model().elements.at(-1)!.name).toBe('Cart API');
    opened.store.undo();
    expect(model()).toBe(before);
    expect(opened.store.canUndo()).toBe(false);
  });

  it('adds nothing when the dialog is cancelled', async () => {
    const before = model();

    await letGo('web');
    await choose('Interface');
    await until(() => expect(dialog()).not.toBeNull());
    element.querySelector<HTMLElement>('cx-relation-choice .cancel')!.click();
    await settle();

    expect(dialog()).toBeNull();
    expect(model()).toBe(before);
    expect(said()).toBe('Nothing added');
  });

  it('adds nothing when the document is locked while the dialog is open', async () => {
    const before = model();

    await letGo('web');
    await choose('Interface');
    await until(() => expect(dialog()).not.toBeNull());
    opened.store.lock();
    kinds()[0]!.click();
    await settle();

    expect(model()).toBe(before);
  });

  it('adds the one type there is without a menu, with the line turned', async () => {
    await letGo('api');
    await until(() => expect(dialog()).not.toBeNull());

    expect(entries()).toEqual([]);
    kinds()[0]!.click();
    await settle();
    const added = model().elements.at(-1)!;
    expect(added.type).toBe('component');
    expect(model().relations).toMatchObject([{ from: added.id, to: 'api' }]);
  });

  it('puts the element where the line was let go, on the grid while snapping is on', async () => {
    const grid = TestBed.inject(GridPreference);
    grid.setSnap(true);
    onTestFinished(() => grid.setSnap(false));

    await letGo('web');
    await choose('Component');

    const added = model().elements.at(-1)!;
    const rect = layoutComponentDiagram(model()).elements.get(added.id)!;
    expect(Math.abs(rect.x + rect.width / 2 - FREE.x)).toBeLessThanOrEqual(20);
    expect(Math.abs(rect.y + rect.height / 2 - FREE.y)).toBeLessThanOrEqual(20);
    const { x, y } = added.position!;
    expect([Math.abs(x % 20), Math.abs(y % 20)]).toEqual([10, 10]);
  });

  it('adds nothing on an element that holds others', async () => {
    const { x, y, width, height } = layoutComponentDiagram(model()).elements.get('shop')!;

    await letGo('web', { x: x + width / 2, y: y + height - 1 });

    expect(entries()).toEqual([]);
    expect(dialog()).toBeNull();
  });

  it.each(['view mode', 'a locked document'])('offers nothing in %s', async (mode) => {
    const before = model();
    if (mode === 'view mode') TestBed.inject(ViewMode).toggle();
    else opened.store.lock();

    await letGo('web');
    await letGo('api');

    expect(entries()).toEqual([]);
    expect(dialog()).toBeNull();
    expect(model()).toBe(before);
  });
});

describe('a line let go on the empty canvas of a use case diagram', () => {
  const model = () => opened.store.model() as UseCaseDiagram;

  beforeEach(() => open(useCaseDiagramEditor, parseUseCaseDiagram(USE_CASE)));

  it('offers the type of the source first, and asks between two use cases', async () => {
    const before = model();

    await letGo('borrow');
    await until(() => expect(entries()).not.toEqual([]));
    expect(offered()).toEqual(['Use case', 'Actor']);
    await choose('Use case');
    await until(() => expect(dialog()).not.toBeNull());
    kinds()
      .find((kind) => kind.dataset['kind'] === 'include')!
      .click();
    await settle();

    const added = model().elements.at(-1)!;
    expect(added).toMatchObject({ type: 'use-case', name: 'Use case' });
    expect(model().relations).toMatchObject([{ kind: 'include', from: 'borrow', to: added.id }]);
    await type('Sign in');
    opened.store.undo();
    expect(model()).toBe(before);
  });

  it('adds nothing when the dialog is cancelled', async () => {
    const before = model();

    await letGo('borrow');
    await choose('Use case');
    await until(() => expect(dialog()).not.toBeNull());
    element.querySelector<HTMLElement>('cx-relation-choice .cancel')!.click();
    await settle();

    expect(model()).toBe(before);
  });

  it('leads an association from the actor added for a use case, without a dialog', async () => {
    await letGo('borrow');
    await choose('Actor');

    const added = model().elements.at(-1)!;
    expect(dialog()).toBeNull();
    expect(model().relations).toMatchObject([
      { kind: 'association', from: added.id, to: 'borrow' },
    ]);
  });

  it('offers an actor an actor first', async () => {
    await letGo('member');
    await until(() => expect(entries()).not.toEqual([]));

    expect(offered()).toEqual(['Actor', 'Use case']);
  });

  it('adds nothing from a system, and says why', async () => {
    await letGo('library');

    expect(entries()).toEqual([]);
    expect(said()).toBe('No relation from Library: a system has no relations');
  });
});

describe('a line let go on the empty canvas of a deployment diagram', () => {
  const model = () => opened.store.model() as DeploymentDiagram;

  beforeEach(() => open(deploymentDiagramEditor, parseDeploymentDiagram(DEPLOYMENT)));

  it.each([
    ['web', 'node', 'communication-path'],
    ['war', 'artifact', 'depends-on'],
  ])('adds to %s the %s without a menu, in one step', async (source, type_, kind) => {
    const before = model();

    await letGo(source);
    await until(() => expect(model()).not.toBe(before));

    expect(entries()).toEqual([]);
    const added = model().elements.at(-1)!;
    expect(added.type).toBe(type_);
    expect(model().relations).toMatchObject([{ kind, from: source, to: added.id }]);
    await type('Other');
    opened.store.undo();
    expect(model()).toBe(before);
    expect(opened.store.canUndo()).toBe(false);
  });
});

describe('a line let go on the empty canvas of a C4 diagram', () => {
  const model = () => opened.store.model() as C4Diagram;

  beforeEach(() => open(c4DiagramEditor, parseC4Diagram(C4)));

  it('asks for the type, then names the element, then the relation, in one step', async () => {
    const before = model();

    await letGo('shop');
    await until(() => expect(entries()).not.toEqual([]));
    expect(offered()).toEqual(['System', 'Person', 'Container']);
    await choose('Container');

    const added = model().elements.at(-1)!;
    expect(added).toMatchObject({ type: 'container', name: 'Container' });
    expect(model().relations).toMatchObject([{ from: 'shop', to: added.id }]);
    expect(said()).toBe('Container added after Shop. Type its name, then press Enter.');
    await type('API');
    expect(said()).toBe('Named API. Type its text, then press Enter.');
    await type('calls', 'Text');

    expect(model().relations[0]!.text).toBe('calls');
    opened.store.undo();
    expect(model()).toBe(before);
    expect(opened.store.canUndo()).toBe(false);
  });

  it('adds nothing where the menu is closed without a choice', async () => {
    const before = model();

    await letGo('visitor');
    await until(() => expect(entries()).not.toEqual([]));
    entries()[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await settle();

    expect(model()).toBe(before);
    expect(opened.store.canUndo()).toBe(false);
  });

  it('adds nothing on a boundary with elements inside', async () => {
    const { x, y, width, height } = layoutC4Diagram(model()).elements.get('zone')!;

    await letGo('shop', { x: x + width / 2, y: y + height - 1 });

    expect(entries()).toEqual([]);
  });
});

describe('the types that may follow', () => {
  it('leave out what holds others, and what a relation may not reach', () => {
    const diagram = parseComponentDiagram(COMPONENT);

    expect(nextTypesOf(COMPONENT_NEXT, diagram, { sourceId: 'shop', at: FREE }).types).toEqual([
      'component',
    ]);
  });

  it('are none for an element that is not there', () => {
    const diagram = parseUseCaseDiagram(USE_CASE);

    expect(nextTypesOf(USE_CASE_NEXT, diagram, { sourceId: 'gone', at: FREE })).toEqual({
      menu: false,
      types: [],
    });
  });

  it('change nothing where the kind of relation does not fit', () => {
    const diagram = parseComponentDiagram(COMPONENT);

    const result = addedNext(COMPONENT_NEXT, diagram, {
      sourceId: 'web',
      type: 'component',
      kind: 'provides' as const,
      at: FREE,
    });

    expect(result.diagram).toBe(diagram);
    expect(result.id).toBeUndefined();
  });
});
