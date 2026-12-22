import { ApplicationRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import {
  FCanvasComponent,
  FDraggableDirective,
  FFlowComponent,
  FSelectionChangeEvent,
} from '@foblex/flow';
import { DocumentRegistry } from '../documents/document-registry';
import { provideEditorKinds } from '../documents/editor-kind';
import { BoxCanvas, boxEditor } from '../documents/testing-kind';
import { Selection } from '../documents/view-state';
import { HOST } from '../host/host-token';
import { MemoryHost } from '../host/memory-host';
import { Shell } from './shell';

// jsdom has no ResizeObserver; f-flow uses it to track node sizes.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

describe('Shell', () => {
  let fixture: ComponentFixture<Shell>;
  let element: HTMLElement;
  let registry: DocumentRegistry;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [{ provide: HOST, useValue: new MemoryHost() }, provideEditorKinds(boxEditor)],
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
  const create = async () => {
    [...element.querySelectorAll('button')]
      .find((button) => button.textContent?.trim() === 'New box diagram')!
      .click();
    await settle();
    return registry.active()!;
  };
  const show = async (id: string) => {
    registry.activate(id);
    await settle();
  };
  const inside = <T>(token: new (...args: never[]) => T): T =>
    fixture.debugElement.query(By.directive(token)).injector.get(token);

  it('mounts only the editor of the active document, with its injector', async () => {
    expect(element.textContent).toContain('No document is open.');

    const first = await create();
    const second = await create();

    expect(element.querySelectorAll('cx-box-canvas')).toHaveLength(1);
    expect(element.querySelectorAll('cx-box-inspector')).toHaveLength(1);
    expect(inside(BoxCanvas).store).toBe(second.store);
    expect(element.querySelector('cx-box-inspector')?.textContent).toBe('Untitled 2');

    await show(first.id);

    expect(element.querySelectorAll('cx-box-canvas')).toHaveLength(1);
    expect(inside(BoxCanvas).store).toBe(first.store);
  });

  it('keeps zoom, position and selection over a change of tab', async () => {
    const first = await create();
    const canvas = inside(FCanvasComponent);
    canvas.transform.position = { x: 120, y: 80 };
    canvas.transform.scaledPosition = { x: 5, y: -10 };
    canvas.transform.scale = 1.5;
    inside(BoxCanvas).selection.set(['b']);
    await settle();
    await vi.waitFor(() => {
      expect(inside(FFlowComponent).getSelection().fNodeIds).toEqual(['b']);
    });

    const second = await create();
    expect(inside(FCanvasComponent).getScale()).not.toBe(1.5);
    expect(inside(FFlowComponent).getSelection().fNodeIds).toEqual([]);

    await show(first.id);

    // f-flow draws, and then selects, a few timers later.
    await vi.waitFor(() => {
      expect(inside(FFlowComponent).getSelection().fNodeIds).toEqual(['b']);
    });
    const restored = inside(FCanvasComponent);
    expect(restored.getScale()).toBe(1.5);
    expect(restored.getPosition()).toEqual({ x: 125, y: 70 });
    expect(second.injector.get(Selection).ids()).toEqual([]);
  });

  it('keeps what f-flow reports as selected', async () => {
    const document = await create();

    inside(FDraggableDirective).fSelectionChange.emit(new FSelectionChangeEvent(['a'], [], []));

    expect(document.injector.get(Selection).ids()).toEqual(['a']);
  });

  it('shows the error of the active document', async () => {
    const document = await create();

    document.store.setError('Broken.');
    await settle();

    expect(element.querySelector('[role=alert]')?.textContent).toBe('Broken.');
  });

  it('says so when a document cannot be made', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(boxEditor, 'load').mockRejectedValueOnce(new Error('offline'));

    await create().catch(() => undefined);

    expect(element.querySelector('[role=alert]')?.textContent).toContain('could not be created');
    expect(registry.documents()).toEqual([]);
  });
});
