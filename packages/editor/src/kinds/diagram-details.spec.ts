import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { DocumentRegistry } from '../documents/document-registry';
import { provideEditorKinds } from '../documents/editor-kind';
import { HOST } from '../host/host-token';
import { MemoryHost } from '../host/memory-host';
import { Shell } from '../shell/shell';
import { classDiagramEditor } from './class/class-diagram-editor';
import { sequenceEditor } from './sequence';

// jsdom has no ResizeObserver; f-flow uses it to track node sizes.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

describe('the details of a diagram', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        { provide: HOST, useValue: new MemoryHost() },
        provideEditorKinds(classDiagramEditor, sequenceEditor),
      ],
    });
  });

  it.each([classDiagramEditor, sequenceEditor])(
    'changes name and description of a $kind.id, each as one undo step',
    async (editor) => {
      const registry = TestBed.inject(DocumentRegistry);
      await registry.create(editor as typeof classDiagramEditor);
      await TestBed.inject(ApplicationRef).whenStable();
      const { details, store } = registry.active()!;
      const before = details!.name();

      details!.setName(' Shop ');
      details!.setDescription('What is sold.');
      expect([details!.name(), details!.description()]).toEqual(['Shop', 'What is sold.']);

      // Nothing new, or no name, is no step.
      details!.setName('Shop');
      details!.setName(' ');
      details!.setDescription(' What is sold. ');
      store.undo();
      expect(details!.description()).toBe('');
      store.undo();
      expect(details!.name()).toBe(before);
      expect(store.canUndo()).toBe(false);

      store.redo();
      store.redo();
      details!.setDescription('');
      expect(store.model()).not.toHaveProperty('description');
    },
  );

  it.each([classDiagramEditor, sequenceEditor])(
    'has a card over the canvas of a $kind.id',
    async (editor) => {
      const registry = TestBed.inject(DocumentRegistry);
      const fixture = TestBed.createComponent(Shell);
      await registry.create(editor as typeof classDiagramEditor);
      const element: HTMLElement = fixture.nativeElement;
      const name = () =>
        element.querySelector<HTMLInputElement>('cx-diagram-details input[aria-label]');
      await vi.waitFor(() => expect(name()).not.toBeNull());

      name()!.value = 'Shop';
      name()!.dispatchEvent(new Event('change'));
      expect(registry.active()!.details!.name()).toBe('Shop');
    },
  );
});
