// What the handles on the bends of a relationship change in the diagram.
import { ApplicationRef } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { type ErDiagram, parseErDiagram } from '@gravionlabs/cartouche-er';
import { Canvas } from '../../canvas/canvas';
import { DocumentRegistry, type OpenDocument } from '../../documents/document-registry';
import { provideEditorKinds } from '../../documents/editor-kind';
import { Selection } from '../../documents/view-state';
import { HOST } from '../../host/host-token';
import { MemoryHost } from '../../host/memory-host';
import { Shell } from '../../shell/shell';
import { MemoryStorage, provideMemoryStorage } from '../../testing/memory-storage';
import { erDiagramEditor } from './er-diagram-editor';

// jsdom has no ResizeObserver; f-flow uses it to track node sizes.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

const SAMPLE = `kind: er-diagram
version: 1
name: Orders
entities:
  - { id: a, name: A, position: { x: 0, y: 0 } }
  - { id: b, name: B, position: { x: 400, y: 400 } }
  - { id: c, name: C }
relationships:
  - { id: plain, from: a, to: b, cardinality: { from: one, to: many } }
  - { id: bent, from: a, to: b, cardinality: { from: one, to: many }, bends: [{ x: 300, y: 40 }, { x: 300, y: 300 }] }
  - { id: loop, from: a, to: a, cardinality: { from: one, to: many } }
`;

describe('the bends of a relationship on the canvas', () => {
  let fixture: ComponentFixture<Shell>;
  let element: HTMLElement;
  let opened: OpenDocument;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideMemoryStorage(new MemoryStorage()),
        { provide: HOST, useValue: new MemoryHost() },
        provideEditorKinds(erDiagramEditor),
      ],
    });
    fixture = TestBed.createComponent(Shell);
    element = fixture.nativeElement;
    // The focus only works in a page.
    document.body.append(element);
    opened = await TestBed.inject(DocumentRegistry).open(erDiagramEditor, {
      model: parseErDiagram(SAMPLE),
      name: 'Orders',
    });
    await vi.waitUntil(() => canvas()?.shown(), { timeout: 4000 });
    await settle();
  });

  afterEach(() => {
    fixture.destroy();
    element.remove();
  });

  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
    await TestBed.inject(ApplicationRef).whenStable();
  };
  const canvas = () =>
    fixture.debugElement.query(By.directive(Canvas))?.componentInstance as Canvas;
  const model = () => opened.store.model() as ErDiagram;
  const bendsOf = (id: string) => model().relationships.find((r) => r.id === id)!.bends;
  const select = async (id: string) => {
    opened.injector.get(Selection).set([id]);
    await settle();
  };
  const handles = () => [...element.querySelectorAll<HTMLElement>('cx-line-bend-handles button')];
  const handle = (key: string) =>
    element.querySelector<HTMLElement>(`cx-line-bend-handles [data-handle="${key}"]`)!;
  const pathOf = (id: string) =>
    element
      .querySelector(`.f-connection[data-cx-id="${id}"] .f-connection-path`)!
      .getAttribute('d');
  const said = () => element.querySelector('cx-er-canvas .announcement')!.textContent!.trimEnd();
  const pointer = (type: string, x: number, y: number, on: EventTarget = document.body) =>
    on.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        isPrimary: true,
        buttons: type === 'pointerup' ? 0 : 1,
        clientX: x,
        clientY: y,
      }),
    );
  const key = async (name: string) => {
    document.activeElement!.dispatchEvent(
      new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }),
    );
    await settle();
  };
  const focused = () => (document.activeElement as HTMLElement).dataset['handle'];

  it('shows the line on the new way during a drag, which is one undo step at its end', async () => {
    const before = model();
    await select('bent');
    const drawn = canvas()
      .connections()
      .find(({ id }) => id === 'bent')!.path;

    pointer('pointerdown', 500, 500, handle('bend-0'));
    pointer('pointermove', 520, 500);
    pointer('pointermove', 550, 510);
    await settle();

    const line = canvas()
      .connections()
      .find(({ id }) => id === 'bent')!;
    expect(line.path).not.toEqual(drawn);
    expect(line.path).toContainEqual({ x: 350, y: 50 });
    expect(model()).toBe(before);

    pointer('pointerup', 550, 510);
    await settle();

    expect(bendsOf('bent')).toEqual([
      { x: 350, y: 50 },
      { x: 300, y: 300 },
    ]);
    expect(said()).toBe('Bend moved');
    expect(focused()).toBe('bend-0');
    opened.store.undo();
    expect(model()).toBe(before);
    expect(opened.store.canUndo()).toBe(false);
  });

  it('draws the old line again after Escape during a drag', async () => {
    const before = model();
    await select('bent');
    const drawn = pathOf('bent');

    pointer('pointerdown', 500, 500, handle('bend-0'));
    pointer('pointermove', 560, 520);
    await settle();
    await key('Escape');
    pointer('pointerup', 560, 520);
    await settle();

    expect(pathOf('bent')).toBe(drawn);
    expect(model()).toBe(before);
    expect(opened.store.canUndo()).toBe(false);
    // Escape was for the drag alone.
    expect(opened.injector.get(Selection).ids()).toEqual(['bent']);
  });

  it('adds a bend by dragging the middle of a line, with the entities where they are', async () => {
    await select('plain');
    const places = canvas().places();
    const [c] = [places.get('c')!];

    pointer('pointerdown', 500, 500, handle('middle-0'));
    pointer('pointermove', 530, 560);
    pointer('pointerup', 530, 560);
    await settle();

    expect(bendsOf('plain')).toHaveLength(1);
    expect(said()).toBe('Bend added');
    expect(canvas().places().get('c')).toEqual(c);
    expect(model().entities.at(-1)!.position).toEqual({ x: c.x, y: c.y });
  });

  it('removes a bend by a double click, and not the relationship', async () => {
    await select('bent');
    for (let i = 0; i < 2; i++) {
      pointer('pointerdown', 500, 500, handle('bend-1'));
      pointer('pointerup', 500, 500);
    }
    handle('bend-1').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    await settle();

    expect(bendsOf('bent')).toEqual([{ x: 300, y: 40 }]);
    expect(said()).toBe('Bend removed');
  });

  it('adds, moves and removes a bend by key', async () => {
    await select('plain');
    element.querySelector<HTMLElement>('f-flow')!.focus();
    await key('Tab');
    expect(focused()).toBe('middle-0');

    // What the browser makes of Enter on a button.
    (document.activeElement as HTMLElement).click();
    await settle();
    expect(focused()).toBe('bend-0');
    const [{ x, y }] = bendsOf('plain')! as [{ x: number; y: number }];

    await key('ArrowRight');
    await key('ArrowUp');
    // One step of the grid, as Alt and an arrow move an entity.
    expect(bendsOf('plain')).toEqual([{ x: x + 20, y: y - 20 }]);
    expect(focused()).toBe('bend-0');

    await key('Delete');
    expect(bendsOf('plain')).toBeUndefined();
    expect(model().relationships).toHaveLength(3);
    expect(focused()).toBe('middle-0');

    // Nothing to remove there, and the relationship stays.
    await key('Delete');
    expect(model().relationships).toHaveLength(3);
  });

  it('is left by Escape, with the relationship still selected', async () => {
    await select('bent');
    handle('bend-0').focus();
    await key('Escape');

    expect(document.activeElement!.localName).toBe('f-flow');
    expect(opened.injector.get(Selection).ids()).toEqual(['bent']);
  });

  it('leaves the choice of the cardinalities in reach, which keeps the bends', async () => {
    await select('bent');
    expect(handles()).toHaveLength(5);
    const choices = [...element.querySelectorAll<HTMLSelectElement>('cx-er-inspector select')];
    const choice = choices.find(({ value }) => value === 'many')!;

    choice.value = 'zero-or-many';
    choice.dispatchEvent(new Event('change', { bubbles: true }));
    await settle();

    expect(model().relationships[1]).toMatchObject({
      cardinality: { from: 'one', to: 'zero-or-many' },
      bends: [
        { x: 300, y: 40 },
        { x: 300, y: 300 },
      ],
    });
    expect(handles()).toHaveLength(5);
  });

  it('has no handles on a relationship of an entity to itself', async () => {
    await select('bent');
    expect(handles()).toHaveLength(5);
    await select('loop');
    expect(handles()).toEqual([]);
  });
});
