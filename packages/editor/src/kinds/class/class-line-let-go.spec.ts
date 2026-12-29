// The class added where a relation was let go on the empty canvas.
import { ApplicationRef } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { type ClassDiagram, classDiagramKind, parseClassDiagram } from '@gravionlabs/cartouche-uml';
import { Canvas } from '../../canvas/canvas';
import { ViewMode } from '../../canvas/view-mode';
import { DocumentRegistry, type OpenDocument } from '../../documents/document-registry';
import { provideEditorKinds } from '../../documents/editor-kind';
import { Selection } from '../../documents/view-state';
import { HOST } from '../../host/host-token';
import { MemoryHost } from '../../host/memory-host';
import { Shell } from '../../shell/shell';
import { MemoryStorage, provideMemoryStorage } from '../../testing/memory-storage';
import { classDiagramEditor } from './class-diagram-editor';

// jsdom has no ResizeObserver; f-flow uses it to track node sizes.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

const SAMPLE = `kind: class-diagram
version: 1
name: Orders
packages:
  - { id: domain, name: Domain }
classes:
  - { id: order, name: Order, package: domain }
  - { id: clock, name: Clock }
`;

describe('a relation let go on the empty canvas of a class diagram', () => {
  let fixture: ComponentFixture<Shell>;
  let element: HTMLElement;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideMemoryStorage(new MemoryStorage()),
        { provide: HOST, useValue: new MemoryHost() },
        provideEditorKinds(classDiagramEditor),
      ],
    });
    fixture = TestBed.createComponent(Shell);
    element = fixture.nativeElement;
    // The focus only works in a page.
    document.body.append(element);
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
  /** On a busy machine f-flow takes longer than `settle`; before that it takes no input. */
  const until = (check: () => void) => vi.waitFor(check, { timeout: 4000 });
  async function open(): Promise<OpenDocument> {
    const opened = await TestBed.inject(DocumentRegistry).open(classDiagramEditor, {
      model: parseClassDiagram(SAMPLE),
      name: 'Orders',
    });
    await settle();
    await until(() => expect(canvas()['rendered']()).toBe(true));
    await settle();
    return opened;
  }
  const canvas = () => fixture.debugElement.query(By.directive(Canvas)).componentInstance as Canvas;
  const model = (opened: OpenDocument) => opened.store.model() as ClassDiagram;
  const choice = () => element.querySelector('cx-relation-choice dialog');
  /** Inside the package Domain, below its classes. */
  const below = (opened: OpenDocument) => {
    const { x, y, height } = classDiagramKind.layout(model(opened)).elements.get('domain')!;
    return { x: x + 100, y: y + height - 1 };
  };
  const letGo = async (opened: OpenDocument) => {
    canvas().lineLetGo.emit({ sourceId: 'clock', at: below(opened), point: { x: 0, y: 0 } });
    await settle();
  };
  const said = () => element.querySelector('cx-class-canvas .announcement')!.textContent;
  const firstKind = async () => {
    choice()!.querySelector<HTMLButtonElement>('.kind')!.click();
    await settle();
  };

  it('asks the kind, adds a class into the package and names it in one undo step', async () => {
    const opened = await open();
    const before = model(opened);

    await letGo(opened);
    expect(choice()!.querySelector('h2')!.textContent).toBe('Relation from Clock to the new class');
    expect(element.querySelector('.hx-menu-item')).toBeNull();
    expect(model(opened)).toBe(before);
    await firstKind();

    const added = model(opened).classes.at(-1)!;
    expect(added).toMatchObject({ name: 'Class', package: 'domain' });
    expect(model(opened).relations.at(-1)).toMatchObject({
      kind: 'association',
      from: 'clock',
      to: added.id,
    });
    expect(opened.injector.get(Selection).ids()).toEqual([added.id]);
    expect(said()).toBe('Class added after Clock. Type its name, then press Enter.');

    const field = () => element.querySelector<HTMLInputElement>('input.rename')!;
    await until(() => expect(globalThis.document.activeElement).toBe(field() ?? 'field'));
    field().value = 'Time';
    field().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await settle();
    expect(model(opened).classes.at(-1)!.name).toBe('Time');
    opened.store.undo();
    expect(model(opened)).toBe(before);
    expect(opened.store.canUndo()).toBe(false);
  });

  it('adds neither when the dialog is cancelled', async () => {
    const opened = await open();
    const before = model(opened);

    await letGo(opened);
    choice()!.querySelector<HTMLButtonElement>('.cancel')!.click();
    await settle();

    expect(choice()).toBeNull();
    expect(model(opened)).toBe(before);
    expect(opened.store.canUndo()).toBe(false);
    expect(said()).toBe('No relation added');
  });

  it.each(['view mode', 'a locked document'])('offers nothing in %s', async (mode) => {
    const opened = await open();
    if (mode === 'view mode') TestBed.inject(ViewMode).toggle();
    else opened.store.lock();

    await letGo(opened);

    expect(choice()).toBeNull();
  });

  it.each(['view mode', 'locked'])(
    'adds nothing when %s by the time of the choice',
    async (state) => {
      const opened = await open();
      const before = model(opened);
      await letGo(opened);
      if (state === 'view mode') TestBed.inject(ViewMode).toggle();
      else opened.store.lock();

      await firstKind();

      expect(model(opened)).toBe(before);
    },
  );
});
