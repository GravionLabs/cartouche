import { ApplicationRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { type StateDiagram, stateDiagramKind } from '@gravionlabs/cartouche-uml';
import { Canvas } from '../../canvas/canvas';
import { DocumentRegistry, type OpenDocument } from '../../documents/document-registry';
import { provideEditorKinds } from '../../documents/editor-kind';
import { Selection } from '../../documents/view-state';
import { HOST } from '../../host/host-token';
import { MemoryHost } from '../../host/memory-host';
import { Shell } from '../../shell/shell';
import { stateDiagramEditor } from './state-diagram-editor';

// jsdom has no ResizeObserver; f-flow uses it to track node sizes.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

describe('state diagram editor', () => {
  let fixture: ComponentFixture<Shell>;
  let element: HTMLElement;
  let registry: DocumentRegistry;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: HOST, useValue: new MemoryHost() },
        provideEditorKinds(stateDiagramEditor),
      ],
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
  async function open(model: StateDiagram): Promise<OpenDocument> {
    const document = await registry.open(stateDiagramEditor, { model, name: 'Order' });
    await settle();
    // On a busy machine f-flow takes longer than `settle`; before that it takes no input.
    await vi.waitFor(() => expect(canvas()['rendered']()).toBe(true), { timeout: 4000 });
    await settle();
    return document;
  }
  const canvas = () => fixture.debugElement.query(By.directive(Canvas)).componentInstance as Canvas;
  const model = (document: OpenDocument) => document.store.model() as StateDiagram;
  const said = () => element.querySelector('cx-state-canvas .announcement')!.textContent;

  describe('an empty diagram', () => {
    const buttons = () => [
      ...element.querySelectorAll<HTMLButtonElement>('cx-state-canvas .empty-diagram button'),
    ];
    const focused = () => document.activeElement?.localName;
    const pressN = async () => {
      document.body.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'n', bubbles: true, cancelable: true }),
      );
      await settle();
    };
    let opened: OpenDocument;

    beforeEach(async () => {
      // The focus only works in a page.
      document.body.appendChild(element);
      opened = await open(stateDiagramKind.create('Empty'));
    });

    afterEach(() => element.remove());

    const expectAdded = (added: object, message: string) => {
      const [only, ...more] = model(opened).states;
      expect(only).toMatchObject(added);
      expect(more).toEqual([]);
      expect(opened.injector.get(Selection).ids()).toEqual([only!.id]);
      expect(said()).toContain(message);
      expect(focused()).toBe('f-flow');
    };

    it('offers the start first and emphasized', () => {
      expect(buttons().map((b) => b.textContent?.trim())).toEqual(['Add start', 'Add state']);
      expect(buttons().map((b) => b.classList.contains('hx-button-outlined'))).toEqual([
        false,
        true,
      ]);
    });

    it.each([
      ['the first button', async () => buttons()[0]!.click()],
      ['N', pressN],
    ])('adds the start with %s, in view, as one undo step', async (_, add) => {
      const fit = vi.spyOn(canvas(), 'fitWhenDrawn');

      await add();
      await settle();

      expectAdded({ type: 'initial' }, 'Start added');
      expect(fit).toHaveBeenCalled();
      opened.store.undo();
      expect(model(opened).states).toEqual([]);
      expect(opened.store.canUndo()).toBe(false);
    });

    it('adds the other element with the second button, and takes the focus', async () => {
      buttons()[1]!.click();
      await settle();

      expect(buttons()).toEqual([]);
      expectAdded({ type: 'state', name: 'State' }, 'State added');
    });

    it('changes nothing while locked', async () => {
      opened.store.lock();

      await pressN();
      for (const button of buttons()) button.click();
      await settle();

      expect(model(opened).states).toEqual([]);
      expect(opened.injector.get(Selection).ids()).toEqual([]);
    });
  });
});
