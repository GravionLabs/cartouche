import { ApplicationRef, ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { DocumentRegistry } from '../documents/document-registry';
import { provideEditorKinds } from '../documents/editor-kind';
import { boxEditor } from '../documents/testing-kind';
import { HOST } from '../host/host-token';
import { MemoryHost } from '../host/memory-host';
import { CODE_EDITOR_FACTORY, type CodeEditorOptions } from '../source/code-editor';
import { MemoryStorage, provideMemoryStorage } from '../testing/memory-storage';
import { DockedSourcePanel } from './docked-source-panel';
import { Shell } from './shell';
import { SourcePanelState } from './source-panel-state';

// jsdom has no ResizeObserver; f-flow uses it to track node sizes.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

@Component({
  selector: 'cx-source-program',
  imports: [DockedSourcePanel, Shell],
  template: `
    <cx-shell [dockedSource]="true" />
    <cx-docked-source-panel [style.visibility]="visibility()" (closed)="closed = closed + 1" />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class SourceProgram {
  readonly visibility = signal('visible');
  closed = 0;
}

describe('DockedSourcePanel', () => {
  let fixture: ComponentFixture<SourceProgram>;
  let element: HTMLElement;
  let host: MemoryHost;
  let typing: CodeEditorOptions | undefined;

  beforeEach(async () => {
    host = new MemoryHost();
    typing = undefined;
    const ignore = () => {};
    TestBed.configureTestingModule({
      providers: [
        provideMemoryStorage(new MemoryStorage()),
        { provide: HOST, useValue: host },
        {
          provide: CODE_EDITOR_FACTORY,
          useValue: async (_: HTMLElement, options: CodeEditorOptions) => {
            typing = options;
            return {
              setText: ignore,
              showError: ignore,
              mark: ignore,
              scrollTo: ignore,
              reveal: ignore,
              destroy: ignore,
            };
          },
        },
        provideEditorKinds(boxEditor),
      ],
    });
    fixture = TestBed.createComponent(SourceProgram);
    element = fixture.nativeElement;
    await settle();
  });

  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
    await TestBed.inject(ApplicationRef).whenStable();
  };
  const panels = () => element.querySelectorAll('cx-source-panel');
  const create = async () => {
    await TestBed.inject(DocumentRegistry).create(boxEditor);
    await settle();
  };

  it('says that no document is open', () => {
    expect(panels()).toHaveLength(0);
    expect(element.querySelector('cx-docked-source-panel')!.textContent).toContain(
      'No document is open.',
    );
  });

  it('shows the source of the active document, and the shell leaves its own out', async () => {
    TestBed.inject(SourcePanelState).setOpen(true);
    await create();
    await create();

    await vi.waitFor(() => expect(panels()).toHaveLength(1));
    expect(element.querySelector('cx-shell cx-source-panel')).toBeNull();
    expect(element.querySelector('[cxSourceResizer]')).toBeNull();
  });

  it('has the shell save what was just typed, also while it is hidden', async () => {
    await create();
    await vi.waitFor(() => expect(typing).toBeDefined());
    typing!.onChange('Typed\nz');
    fixture.componentInstance.visibility.set('hidden');
    await settle();

    document.body.dispatchEvent(
      new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true, cancelable: true }),
    );

    await vi.waitFor(() => expect(host.readFile('Untitled.boxes')).toBe('Typed\nz'));
  });

  it('says when its close button was chosen', async () => {
    await create();
    const close = () =>
      element.querySelector<HTMLButtonElement>('[aria-label="Close source"]') ?? undefined;
    await vi.waitFor(() => expect(close()).toBeDefined());

    close()!.click();

    expect(fixture.componentInstance.closed).toBe(1);
  });
});
