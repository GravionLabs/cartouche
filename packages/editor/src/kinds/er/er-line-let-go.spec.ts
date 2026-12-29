// The entity added where a relationship was let go on the empty canvas.
import { ApplicationRef } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { type ErDiagram, parseErDiagram } from '@gravionlabs/cartouche-er';
import { Canvas } from '../../canvas/canvas';
import { ViewMode } from '../../canvas/view-mode';
import { DocumentRegistry, type OpenDocument } from '../../documents/document-registry';
import { provideEditorKinds } from '../../documents/editor-kind';
import { Selection } from '../../documents/view-state';
import { HOST } from '../../host/host-token';
import { MemoryHost } from '../../host/memory-host';
import { Shell } from '../../shell/shell';
import { erDiagramEditor } from './er-diagram-editor';

// jsdom has no ResizeObserver; f-flow uses it to track node sizes.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

const SAMPLE = `kind: er-diagram
version: 1
name: Shop
entities:
  - { id: customer, name: Customer }
  - { id: order, name: Order }
`;

describe('a relationship let go on the empty canvas of an entity-relationship diagram', () => {
  let fixture: ComponentFixture<Shell>;
  let element: HTMLElement;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: HOST, useValue: new MemoryHost() },
        provideEditorKinds(erDiagramEditor),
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
  /** On a busy machine f-flow takes longer than `settle`; before that it takes no input. */
  const until = (check: () => void) => vi.waitFor(check, { timeout: 4000 });
  async function open(): Promise<OpenDocument> {
    const opened = await TestBed.inject(DocumentRegistry).open(erDiagramEditor, {
      model: parseErDiagram(SAMPLE),
      name: 'Shop',
    });
    await settle();
    await until(() => expect(canvas()['rendered']()).toBe(true));
    await settle();
    return opened;
  }
  const canvas = () => fixture.debugElement.query(By.directive(Canvas)).componentInstance as Canvas;
  const model = (opened: OpenDocument) => opened.store.model() as ErDiagram;
  const click = async (selector: string) => {
    element.querySelector<HTMLElement>(selector)!.click();
    await settle();
  };
  const press = async (target: Element, key: string) => {
    target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    await settle();
  };
  const dialog = () => element.querySelector<HTMLElement>('cx-cardinality-choice dialog');
  const letGo = async () => {
    canvas().lineLetGo.emit({
      sourceId: 'order',
      at: { x: 900, y: 700 },
      point: { x: 0, y: 0 },
    });
    await settle();
  };
  const said = () => element.querySelector('cx-er-canvas .announcement')!.textContent;

  it('asks the cardinalities, adds an entity and names it in one undo step', async () => {
    const document = await open();
    const before = model(document);

    await letGo();
    expect(dialog()!.querySelector('h2')!.textContent).toBe(
      'Relationship from Order to the new entity',
    );
    expect(model(document)).toBe(before);
    await click('cx-cardinality-choice .add');

    const added = model(document).entities.at(-1)!;
    expect(added.name).toBe('Entity');
    expect(model(document).relationships.at(-1)).toMatchObject({
      from: 'order',
      to: added.id,
      cardinality: { from: 'one', to: 'zero-or-many' },
    });
    expect(document.injector.get(Selection).ids()).toEqual([added.id]);
    expect(said()).toBe('Entity added after Order. Type its name, then press Enter.');

    const field = () => element.querySelector<HTMLInputElement>('input.rename')!;
    await until(() => expect(field()).not.toBeNull());
    field().value = 'Invoice';
    await press(field(), 'Enter');
    expect(model(document).entities.at(-1)!.name).toBe('Invoice');
    document.store.undo();
    expect(model(document)).toBe(before);
    expect(document.store.canUndo()).toBe(false);
  });

  it('adds neither when the dialog is cancelled', async () => {
    const document = await open();
    const before = model(document);

    await letGo();
    await click('cx-cardinality-choice .cancel');

    expect(dialog()).toBeNull();
    expect(model(document)).toBe(before);
    expect(document.store.canUndo()).toBe(false);
    expect(said()).toBe('No relationship added');
  });

  it.each(['view mode', 'a locked document'])('offers nothing in %s', async (mode) => {
    const document = await open();
    if (mode === 'view mode') TestBed.inject(ViewMode).toggle();
    else document.store.lock();

    await letGo();

    expect(dialog()).toBeNull();
  });

  it.each(['view mode', 'locked'])(
    'adds nothing when %s by the time of the choice',
    async (state) => {
      const document = await open();
      const before = model(document);
      await letGo();
      if (state === 'view mode') TestBed.inject(ViewMode).toggle();
      else document.store.lock();

      await click('cx-cardinality-choice .add');

      expect(model(document)).toBe(before);
    },
  );
});
