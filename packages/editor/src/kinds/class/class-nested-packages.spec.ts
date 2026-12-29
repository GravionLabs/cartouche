import { ApplicationRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { classDiagramKind, parseClassDiagram, type ClassDiagram } from '@gravionlabs/cartouche-uml';
import { Canvas } from '../../canvas/canvas';
import { DocumentRegistry, type OpenDocument } from '../../documents/document-registry';
import { provideEditorKinds } from '../../documents/editor-kind';
import { Selection } from '../../documents/view-state';
import { HOST } from '../../host/host-token';
import { MemoryHost } from '../../host/memory-host';
import { Shell } from '../../shell/shell';
import { dragWithMouse } from '../../testing/drag';
import { provideMemoryStorage } from '../../testing/memory-storage';
import { classDiagramEditor } from './class-diagram-editor';

// jsdom has no ResizeObserver; f-flow uses it to track node sizes.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

const NESTED = `kind: class-diagram
version: 1
name: Shop
packages:
  - { id: orders, name: Orders, parent: domain }
  - { id: domain, name: Domain }
classes:
  - { id: order, name: Order, package: orders }
  - { id: item, name: Item, package: domain }
  - { id: clock, name: Clock }
`;

describe('class diagram editor with packages in packages', () => {
  let fixture: ComponentFixture<Shell>;
  let element: HTMLElement;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideMemoryStorage(),
        { provide: HOST, useValue: new MemoryHost() },
        provideEditorKinds(classDiagramEditor),
      ],
    });
    fixture = TestBed.createComponent(Shell);
    element = fixture.nativeElement;
    await settle();
  });

  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
    await TestBed.inject(ApplicationRef).whenStable();
  };
  async function open(): Promise<OpenDocument> {
    const document = await TestBed.inject(DocumentRegistry).open(classDiagramEditor, {
      model: parseClassDiagram(NESTED),
      name: 'Shop',
    });
    await settle();
    const canvas = fixture.debugElement.query(By.directive(Canvas)).componentInstance as Canvas;
    // On a busy machine f-flow takes longer than `settle`; before that it takes no input.
    await vi.waitFor(() => expect(canvas['rendered']()).toBe(true), { timeout: 4000 });
    await settle();
    return document;
  }
  const model = (document: OpenDocument) => document.store.model() as ClassDiagram;
  const rect = (document: OpenDocument, id: string) =>
    classDiagramKind.layout(model(document)).elements.get(id)!;
  const press = async (key: string) => {
    element
      .querySelector('f-flow')!
      .dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    await settle();
  };
  const group = (name: string) =>
    [...element.querySelectorAll<HTMLElement>('.f-group')].find((g) =>
      g.getAttribute('aria-label')!.startsWith(`Package ${name}`),
    )!;

  it('draws the outer one first and says where the inner one lies', async () => {
    const document = await open();

    expect(
      [...element.querySelectorAll('.f-group')].map((g) => g.getAttribute('aria-label')),
    ).toEqual(['Package Domain', 'Package Orders, in package Domain']);
    const [outer, inner] = [rect(document, 'domain'), rect(document, 'orders')];
    expect(inner.x).toBeGreaterThan(outer.x);
    expect(inner.x + inner.width).toBeLessThan(outer.x + outer.width);
  });

  const canvas = () => fixture.debugElement.query(By.directive(Canvas)).componentInstance as Canvas;
  const marked = () =>
    [...element.querySelectorAll('.drop-target')].map((e) =>
      e.closest('.f-group')!.getAttribute('aria-label'),
    );
  const spoken = (within: string) =>
    element.querySelector(`${within} .announcement`)!.textContent!.trim();
  const parents = (document: OpenDocument) =>
    Object.fromEntries([
      ...model(document).packages.map((p) => [p.id, p.parent]),
      ...model(document).classes.map((c) => [c.id, c.package]),
    ]);

  it('marks the package under a dragged one, and drops into it as one step', async () => {
    const document = await open();
    const before = model(document);
    const { x, y } = rect(document, 'domain');
    const at = { x: x + 5, y: y + 5 };

    canvas().draggedOver.emit({ ids: ['orders', 'clock'], at });
    await settle();
    // The class would get another package there; `orders` lies there already.
    expect(marked()).toEqual(['Package Domain']);
    canvas().draggedOver.emit(undefined);
    await settle();
    expect(marked()).toEqual([]);
    expect(model(document)).toBe(before);

    const out = { x: 9000, y: 9000 };
    canvas().moved.emit([{ id: 'orders', position: out, at: out }]);
    await settle();
    expect(parents(document)).toMatchObject({ orders: undefined, order: 'orders' });
    expect(spoken('cx-class-canvas')).toBe('Orders moved out of Domain');
    document.store.undo();
    expect(model(document)).toBe(before);
  });

  const inspector = () => element.querySelector<HTMLElement>('cx-class-inspector')!;
  const select = async (document: OpenDocument, ...ids: string[]) => {
    document.injector.get(Selection).set(ids);
    await settle();
  };
  const field = () => inspector().querySelector<HTMLSelectElement>('select[name="parent"]')!;
  const options = () => [...field().options].map((o) => o.textContent!.trim());

  it('chooses the parent of a package in the inspector, without a circle', async () => {
    const document = await open();
    const before = model(document);

    await select(document, 'domain');
    // `orders` lies in it.
    expect(options()).toEqual(['None']);

    await select(document, 'orders');
    expect(options()).toEqual(['None', 'Domain']);
    field().value = '';
    field().dispatchEvent(new Event('change'));
    await settle();
    expect(parents(document)['orders']).toBeUndefined();
    expect(spoken('cx-class-inspector')).toBe('Orders moved out of Domain');
    document.store.undo();
    expect(model(document)).toBe(before);
  });

  it('moves several selected packages and classes together, as one step', async () => {
    const document = await open();
    const before = model(document);

    await select(document, 'orders', 'order', 'clock');
    expect(options()).toEqual(['Different packages', 'No package', 'Domain']);
    field().value = 'domain';
    inspector().querySelector<HTMLButtonElement>('[data-action="move-into"]')!.click();
    await settle();

    // `order` goes along with its package.
    expect(parents(document)).toEqual({
      orders: 'domain',
      domain: undefined,
      order: 'orders',
      item: 'domain',
      clock: 'domain',
    });
    expect(spoken('cx-class-inspector')).toBe('Clock moved into Domain');
    document.store.undo();
    expect(model(document)).toBe(before);
  });

  it('keeps what lay in a package that is deleted in the inspector', async () => {
    const document = await open();

    await select(document, 'orders');
    inspector().querySelector<HTMLButtonElement>('footer button.danger')!.click();
    await settle();

    expect(parents(document)).toEqual({
      domain: undefined,
      order: 'domain',
      item: 'domain',
      clock: undefined,
    });
  });

  it.each(['drag', 'keyboard'])(
    'moves all that lies in the outer one as one step of undo, by %s, and saves it',
    async (by) => {
      const document = await open();
      const before = model(document);
      const ids = ['domain', 'orders', 'order', 'item'];
      const places = ids.map((id) => rect(document, id));
      const clock = rect(document, 'clock');

      if (by === 'drag') {
        await dragWithMouse(group('Domain').querySelector('.package-head')!, { x: 0, y: 400 });
        await settle();
      } else {
        group('Domain').focus();
        await settle();
        await press(' ');
        await press('ArrowDown');
        element.querySelector('f-flow')!.dispatchEvent(new KeyboardEvent('keyup', { key: ' ' }));
        await settle();
      }

      const down = rect(document, 'domain').y - places[0]!.y;
      expect(down).toBeGreaterThan(0);
      expect(ids.map((id) => rect(document, id))).toEqual(
        places.map((place) => ({ ...place, y: place.y + down })),
      );
      expect(rect(document, 'clock')).toEqual(clock);
      const saved = classDiagramKind.parse(classDiagramKind.serialize(model(document))).model;
      expect(saved.packages.map(({ parent }) => parent)).toEqual(['domain', undefined]);
      expect(classDiagramKind.layout(saved).elements).toEqual(
        classDiagramKind.layout(model(document)).elements,
      );

      document.store.undo();
      expect(model(document)).toEqual(before);
    },
  );
});
