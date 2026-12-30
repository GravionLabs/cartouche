/**
 * axe and the size of the targets on the open menu of Import, beside `a11y.spec.ts`, which would
 * outgrow its size with it.
 */
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideEditorKinds } from '../documents/editor-kind';
import { HOST } from '../host/host-token';
import { MemoryHost } from '../host/memory-host';
import { classDiagramEditor } from '../kinds/class/class-diagram-editor';
import { deploymentDiagramEditor } from '../kinds/deployment/deployment-diagram-editor';
import { erDiagramEditor } from '../kinds/er/er-diagram-editor';
import { axeFindings, smallTargets } from '../testing/axe';
import themeCss from '../theme/theme.css' with { loader: 'text' };
import { Theme, type ThemeName } from '../theme/theme';
import { Shell } from './shell';

// jsdom has no ResizeObserver; f-flow uses it to track node sizes.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

describe('accessibility of the menu of Import', () => {
  const style = document.createElement('style');
  beforeAll(async () => {
    style.textContent = themeCss;
    document.head.append(style);
    // The first run of axe takes seconds on a busy machine.
    await axeFindings();
  }, 30_000);
  afterAll(() => style.remove());
  afterEach(() => document.body.replaceChildren());

  it.each<ThemeName>(['light', 'dark', 'high-contrast'])(
    'has no axe findings and targets of at least 24×24 px when open, %s theme',
    async (theme) => {
      TestBed.configureTestingModule({
        providers: [
          { provide: HOST, useValue: new MemoryHost() },
          provideEditorKinds(classDiagramEditor, erDiagramEditor, deploymentDiagramEditor),
        ],
      });
      const fixture = TestBed.createComponent(Shell);
      const element = fixture.nativeElement as HTMLElement;
      // In the page, as a program has it: axe checks the whole body.
      document.body.append(element);
      const settle = () => TestBed.inject(ApplicationRef).whenStable();
      TestBed.inject(Theme).choose(theme);
      await vi.waitFor(async () => {
        await settle();
        expect(element.querySelector('.empty [data-file=import]')).not.toBeNull();
      });

      element.querySelector<HTMLButtonElement>('.empty [data-file=import]')!.click();
      await settle();

      expect(element.querySelectorAll('cx-import-menu [role=menuitem]')).toHaveLength(6);
      expect(await axeFindings()).toEqual([]);
      expect(smallTargets()).toEqual([]);
      fixture.destroy();
    },
    30_000,
  );
});
