// axe and the size of the targets on the views of one kind of diagram, for a spec of its own beside
// `a11y.spec.ts`, which would outgrow its size with all of them.
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { DocumentRegistry } from '../documents/document-registry';
import { type DiagramEditorKind, provideEditorKinds } from '../documents/editor-kind';
import { Selection } from '../documents/view-state';
import { HOST } from '../host/host-token';
import { MemoryHost } from '../host/memory-host';
import { Shell } from '../shell/shell';
import themeCss from '../theme/theme.css' with { loader: 'text' };
import { Theme, type ThemeName } from '../theme/theme';
import { axeFindings, smallTargets } from './axe';

const THEMES: readonly ThemeName[] = ['light', 'dark', 'high-contrast'];

export interface KindView {
  readonly name: string;
  /** The document that is opened. */
  readonly text: string;
  /** What must be on the page then. */
  readonly shown: string;
  /** The element whose name is being typed. */
  readonly naming?: string;
  /** The elements that are selected. */
  readonly selected?: readonly string[];
}

/** Describes the tests of the views of a kind; `kinds` is what the tests call its diagrams. */
export function describeKindA11y(
  kinds: string,
  editor: DiagramEditorKind,
  views: readonly KindView[],
): void {
  // jsdom has no ResizeObserver; f-flow uses it to track node sizes.
  globalThis.ResizeObserver ??= class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };

  const style = document.createElement('style');
  let shownElement: HTMLElement | undefined;
  let destroy: (() => void) | undefined;

  beforeAll(async () => {
    style.textContent = themeCss;
    document.head.append(style);
    // The first run of axe takes seconds on a busy machine.
    await axeFindings();
  }, 30_000);

  afterAll(() => style.remove());

  afterEach(() => {
    destroy?.();
    shownElement?.remove();
  });

  async function show({ text, shown, naming, selected }: KindView): Promise<void> {
    TestBed.configureTestingModule({
      providers: [{ provide: HOST, useValue: new MemoryHost() }, provideEditorKinds(editor)],
    });
    const fixture = TestBed.createComponent(Shell);
    destroy = () => fixture.destroy();
    shownElement = fixture.nativeElement as HTMLElement;
    // In the page, as a program has it: axe checks the whole body.
    document.body.append(shownElement);
    const settle = async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
      await TestBed.inject(ApplicationRef).whenStable();
    };
    await settle();
    const { kind } = await editor.load();
    const opened = await TestBed.inject(DocumentRegistry).open(editor, {
      model: kind.parse(text).model,
      name: 'Order',
    });
    await settle();
    if (selected !== undefined) {
      opened.injector.get(Selection).set(selected);
      await settle();
    }
    if (naming !== undefined) {
      opened.injector.get(Selection).set([naming]);
      await settle();
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'F2', bubbles: true }));
    }
    // What is checked is really there: an axe run over an empty page finds nothing.
    await vi.waitFor(() => expect(document.querySelector(shown)).not.toBeNull(), { timeout: 4000 });
    await settle();
  }

  describe.each(THEMES)(`accessibility of ${kinds}, %s theme`, (theme) => {
    it.each(views)(
      'has no axe findings in $name',
      async (view) => {
        await show(view);
        TestBed.inject(Theme).choose(theme);
        await TestBed.inject(ApplicationRef).whenStable();

        expect(document.documentElement.classList.contains('app-dark')).toBe(theme !== 'light');
        expect(await axeFindings()).toEqual([]);
      },
      30_000,
    );
  });

  describe(`WCAG 2.2: 2.5.8 target size of ${kinds}`, () => {
    it.each(views)(
      'has targets of at least 24×24 px in $name',
      async (view) => {
        await show(view);

        expect(smallTargets()).toEqual([]);
      },
      30_000,
    );
  });
}
