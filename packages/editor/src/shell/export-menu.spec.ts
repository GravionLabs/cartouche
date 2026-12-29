// The choices of the export menu: theme, background and scale. What the menu offers is in
// `shell-menus.spec.ts`.

import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { SvgOptions } from '@gravionlabs/cartouche-format';
import { DocumentRegistry } from '../documents/document-registry';
import { provideEditorKinds } from '../documents/editor-kind';
import { boxEditor, boxKind, type Boxes } from '../documents/testing-kind';
import { Selection } from '../documents/view-state';
import { HOST } from '../host/host-token';
import { MemoryHost } from '../host/memory-host';
import { axeFindings, smallTargets } from '../testing/axe';
import { MemoryStorage, provideMemoryStorage } from '../testing/memory-storage';
import themeCss from '../theme/theme.css' with { loader: 'text' };
import { Theme, type ThemeName } from '../theme/theme';
import { type PngOptions, SVG_TO_PNG } from './png';
import { TestingProgram } from './testing-program';

// jsdom has no ResizeObserver; f-flow uses it to track node sizes.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

const kind = { ...boxKind, svg: () => '<svg/>' };
const editor = { ...boxEditor, load: async () => ({ ...(await boxEditor.load()), kind }) };

describe('the export menu: theme, background and scale', () => {
  let element: HTMLElement;
  let registry: DocumentRegistry;
  let host: MemoryHost;
  let storage: MemoryStorage;
  let drawn: string[];
  let pngOptions: (PngOptions | undefined)[];
  let reducedTo: number | undefined;

  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
    await TestBed.inject(ApplicationRef).whenStable();
  };
  const setUp = async (remembered = new MemoryStorage()) => {
    host = new MemoryHost();
    storage = remembered;
    drawn = [];
    pngOptions = [];
    reducedTo = undefined;
    TestBed.configureTestingModule({
      providers: [
        provideMemoryStorage(storage),
        { provide: HOST, useValue: host },
        {
          provide: SVG_TO_PNG,
          useValue: async (svg: string, how?: PngOptions) => {
            drawn.push(svg);
            pngOptions.push(how);
            return { content: new Uint8Array([137]), reducedTo };
          },
        },
        provideEditorKinds(editor),
      ],
    });
    registry = TestBed.inject(DocumentRegistry);
    element = TestBed.createComponent(TestingProgram).nativeElement;
    // In the page, as a program has it: axe checks the whole body.
    document.body.append(element);
    await settle();
  };
  const click = async (selector: string) => {
    element.querySelector<HTMLElement>(selector)!.click();
    await settle();
  };
  const open = async (title: string, ...boxes: string[]) => {
    await registry.open(editor, { model: { title, boxes }, name: title });
    await settle();
    // The menus are chunks of their own, which the first test has to wait for.
    await vi.waitFor(() => expect(element.querySelector('[data-action=export]')).not.toBeNull());
    await settle();
  };

  afterEach(() => {
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
    document.body.replaceChildren();
  });

  const radio = (group: string, value: string) =>
    element.querySelector<HTMLInputElement>(`[name=cx-export-${group}][value="${value}"]`)!;
  const checked = () =>
    [...element.querySelectorAll<HTMLInputElement>('cx-export-options input:checked')].map(
      (input) => input.value,
    );
  const choose = async (group: string, value: string) => {
    radio(group, value).click();
    await settle();
  };
  /** A drawing that says how it was asked for. */
  const drawsItsOptions = async (remembered?: MemoryStorage) => {
    await setUp(remembered);
    vi.spyOn(kind, 'svg').mockImplementation(
      ((model: Boxes, options: SvgOptions) =>
        `<svg data-boxes="${model.boxes.join()}">${JSON.stringify(options)}</svg>`) as never,
    );
    await open('a', 'x', 'y');
    await click('[data-action=export]');
  };
  const drawnWith = (options: SvgOptions, boxes = 'x,y') =>
    `<svg data-boxes="${boxes}">${JSON.stringify(options)}</svg>`;
  const use = async (file: string, action: 'save' | 'copy') => {
    if (!element.querySelector('[role=dialog]')) await click('[data-action=export]');
    await click(`[data-file="${file}"] [data-export=${action}]`);
  };

  it('starts light, on a background and at twice the size', async () => {
    await drawsItsOptions();

    expect(checked()).toEqual(['light', 'color', '2']);
    expect(element.querySelector('cx-export-options')?.textContent).not.toContain('A PNG is light');
    await use('a.svg', 'save');
    await use('a.png', 'save');

    expect(host.exported[0]!.content).toBe(drawnWith({ theme: 'light' }));
    expect(drawn).toEqual([drawnWith({ theme: 'light' })]);
    expect(pngOptions).toEqual([{ scale: 2, onWhite: true }]);
  });

  it('draws downloads and copies as chosen', async () => {
    await drawsItsOptions();

    await choose('theme', 'dark');
    await choose('background', 'none');
    await choose('scale', '3');
    await use('a.svg', 'save');
    await use('a.svg', 'copy');
    const copiedText = host.clipboard;
    await use('a.png', 'save');
    await use('a.png', 'copy');

    const chosen = drawnWith({ theme: 'dark', background: 'none' });
    expect(host.exported[0]!.content).toBe(chosen);
    expect(copiedText).toEqual({ text: chosen });
    expect(drawn).toEqual([chosen, chosen]);
    expect(pngOptions).toEqual([
      { scale: 3, onWhite: false },
      { scale: 3, onWhite: false },
    ]);
  });

  it('makes a light PNG with automatic, and says so', async () => {
    await drawsItsOptions();

    await choose('theme', 'auto');
    expect(element.querySelector('cx-export-options')?.textContent).toContain('A PNG is light.');
    await use('a.svg', 'save');
    await use('a.png', 'save');

    expect(host.exported[0]!.content).toBe(drawnWith({ theme: 'auto' }));
    expect(drawn).toEqual([drawnWith({ theme: 'light' })]);
    expect(pngOptions).toEqual([{ scale: 2, onWhite: true }]);
  });

  it('draws the selection as chosen, also the copied picture', async () => {
    await drawsItsOptions();
    const withPart = {
      ...kind,
      part: (model: Boxes, ids: readonly string[]) => ({ ...model, boxes: [...ids] }),
    };
    const document = registry.openLoaded(
      { ...(await editor.load()), kind: withPart },
      { model: { title: 'b', boxes: ['x', 'y'] }, name: 'b' },
    );
    await settle();
    document.injector.get(Selection).set(['y']);
    await settle();
    await click('[data-action=export]');
    await click('[data-export=selection]');

    await choose('theme', 'dark');
    await use('b-selection.svg', 'save');
    await click('[data-action=export]');
    await click('[data-export=selection]');
    await click('[data-file="b-selection.png"] [data-export=copy]');

    const chosen = drawnWith({ theme: 'dark' }, 'y');
    expect(host.exported[0]!.content).toBe(chosen);
    expect(drawn).toEqual([chosen]);
    expect(pngOptions).toEqual([{ scale: 2, onWhite: false }]);
  });

  it('takes back "Copied" when a choice changes', async () => {
    await drawsItsOptions();
    const button = () => element.querySelector('[data-file="a.svg"] [data-export=copy]');
    await click('[data-file="a.svg"] [data-export=copy]');
    expect(button()?.textContent?.trim()).toBe('Copied');

    await choose('background', 'none');

    expect(button()?.textContent?.trim()).toBe('Copy');
  });

  it('remembers the choice on the device', async () => {
    await drawsItsOptions();
    await choose('theme', 'dark');
    await choose('background', 'none');
    await choose('scale', '4');
    const remembered = storage;
    TestBed.resetTestingModule();
    vi.restoreAllMocks();

    await drawsItsOptions(remembered);

    expect(checked()).toEqual(['dark', 'none', '4']);
  });

  it('takes what it cannot read for the first choice', async () => {
    const remembered = new MemoryStorage();
    remembered.write('cartouche-export-theme', 'sepia');
    remembered.write('cartouche-export-background', '');
    remembered.write('cartouche-export-scale', '9');

    await drawsItsOptions(remembered);

    expect(checked()).toEqual(['light', 'color', '2']);
  });

  it('names the chosen scale when a picture was reduced', async () => {
    await drawsItsOptions();
    await choose('scale', '4');
    reducedTo = 3.5;

    await use('a.png', 'save');

    expect(registry.active()!.store.notice()).toBe(
      '"a.png" is reduced to 3.50 times the size of the SVG instead of 4, to stay within 16384 px per side.',
    );
  });

  describe('accessibility', () => {
    const style = document.createElement('style');
    beforeAll(() => {
      style.textContent = themeCss;
      document.head.append(style);
    });
    afterAll(() => style.remove());

    it.each<ThemeName>(['light', 'dark', 'high-contrast'])(
      'has no axe findings and no small target, %s theme',
      async (theme) => {
        await setUp();
        TestBed.inject(Theme).choose(theme);
        await open('a', 'x');
        await click('[data-action=export]');
        // With its hint, which only automatic shows.
        await choose('theme', 'auto');

        expect(element.querySelector('cx-export-options')?.textContent).toContain(
          'A PNG is light.',
        );
        expect(await axeFindings()).toEqual([]);
        expect(smallTargets(element.querySelector('cx-export-menu [role=dialog]')!)).toEqual([]);
      },
    );
  });
});
