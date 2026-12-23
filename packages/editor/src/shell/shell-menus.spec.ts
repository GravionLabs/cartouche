import { ApplicationRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { FCanvasComponent } from '@foblex/flow';
import type { DiagramKind } from '@gravionlabs/cartouche-format';
import { DocumentRegistry } from '../documents/document-registry';
import { DocumentFindings } from '../documents/findings';
import { provideEditorKinds } from '../documents/editor-kind';
import { boxEditor, boxKind, type Boxes } from '../documents/testing-kind';
import { Selection } from '../documents/view-state';
import { HOST } from '../host/host-token';
import { MemoryHost } from '../host/memory-host';
import { LAST_KIND_STORAGE_KEY } from './last-kind';
import { SVG_TO_PNG, svgToPng } from './png';
import { TestingProgram } from './testing-program';

// jsdom has no ResizeObserver; f-flow uses it to track node sizes.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

/** The test kind with renderers: an exporter with a text and a binary file, and one that fails. */
const kind = {
  ...boxKind,
  svg: () => '<svg id="drawing"/>',
  exporters: [
    {
      id: 'list',
      label: 'List',
      export: async (model: Boxes, { baseName }: { baseName: string }) => [
        { name: `${baseName}.txt`, mediaType: 'text/plain', content: model.boxes.join() },
        { name: `${baseName}.bin`, mediaType: 'application/x', content: new Uint8Array([1]) },
      ],
    },
    {
      id: 'broken',
      label: 'Broken',
      export: () => {
        throw new Error('No luck.');
      },
    },
  ],
};
const editor = {
  ...boxEditor,
  load: async () => ({ ...(await boxEditor.load()), kind }),
  description: 'Boxes in a row.',
  samples: [
    { id: 'one-box', name: 'One box', description: 'A single box.', load: async () => 'One\nx' },
    {
      id: 'three-boxes',
      name: 'Three boxes',
      description: 'Three in a row.',
      load: async () => 'Three\nx\ny\nz',
    },
  ],
};

/** A second kind, without a description and samples. */
const plain = { ...editor, id: 'plain', label: 'plain list', description: undefined, samples: [] };

describe('Shell menus', () => {
  let fixture: ComponentFixture<TestingProgram>;
  let element: HTMLElement;
  let registry: DocumentRegistry;
  let host: MemoryHost;
  let drawn: string[];
  let reducedTo: number | undefined;

  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
    await TestBed.inject(ApplicationRef).whenStable();
  };
  const setUp = async (options?: ConstructorParameters<typeof MemoryHost>[0]) => {
    host = new MemoryHost(options);
    drawn = [];
    reducedTo = undefined;
    TestBed.configureTestingModule({
      providers: [
        { provide: HOST, useValue: host },
        {
          provide: SVG_TO_PNG,
          useValue: async (svg: string) => {
            drawn.push(svg);
            return { content: new Uint8Array([137]), reducedTo };
          },
        },
        provideEditorKinds(editor, plain),
      ],
    });
    registry = TestBed.inject(DocumentRegistry);
    fixture = TestBed.createComponent(TestingProgram);
    element = fixture.nativeElement;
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
    await vi.waitFor(() => expect(element.querySelector('[data-action=problems]')).not.toBeNull());
    await settle();
    return registry.active()!;
  };

  describe('problems', () => {
    beforeEach(() => setUp());

    const button = () => element.querySelector<HTMLElement>('[data-action=problems]')!;
    const node = (index: number) => element.querySelectorAll<HTMLElement>('.f-node')[index]!;

    it('counts the findings per severity on the button of the toolbar', async () => {
      await open('Draft', 'bad1', 'bad2', 'odd', 'fine');

      const counts = [...button().querySelectorAll('.count')].map((count) => [
        count.getAttribute('data-severity'),
        count.textContent,
      ]);
      expect(counts).toEqual([
        ['error', '2'],
        ['warning', '1'],
        ['info', '1'],
      ]);
      expect(button().getAttribute('aria-label')).toBe('Problems: 2 errors, 1 warning, 1 hint');
      expect(button().closest('cx-editor-toolbar')).not.toBeNull();
    });

    it('marks the findings on their element, and takes the mark away with them', async () => {
      const document = await open('Boxes', 'bad', 'fine');

      expect(node(0).getAttribute('data-severity')).toBe('error');
      expect(node(0).getAttribute('aria-label')).toBe('1 error');
      expect(node(1).hasAttribute('data-severity')).toBe(false);

      document.store.apply(() => ({ title: 'Boxes', boxes: ['good', 'fine'] }));
      await settle();

      expect(element.querySelector('.f-node[data-severity]')).toBeNull();
      expect(button().querySelector('.count')).toBeNull();
    });

    it('lists those of the active document; choosing one selects the element', async () => {
      const first = await open('Draft', 'fine', 'odd', 'bad');
      await open('Clean', 'fine');
      await click('[data-action=problems]');
      expect(element.querySelector('[role=dialog]')?.textContent).toContain(
        'Nothing to point out.',
      );

      registry.activate(first.id);
      await settle();
      await click('[data-action=problems]');
      const rows = [...element.querySelectorAll<HTMLButtonElement>('.finding')];
      expect(rows.map((row) => row.dataset['severity'])).toEqual(['error', 'warning', 'info']);
      // A finding about the whole diagram has nothing to select.
      expect(rows[2]!.disabled).toBe(true);

      rows[0]!.click();
      await settle();

      expect(first.injector.get(Selection).ids()).toEqual(['bad']);
      expect(element.querySelector('[role=dialog]')).toBeNull();
    });

    it('brings the chosen element into view', async () => {
      await open('Boxes', 'fine', 'bad');
      const canvas = fixture.debugElement
        .query(By.directive(FCanvasComponent))
        .injector.get(FCanvasComponent);
      canvas.transform.position = { x: -5000, y: -5000 };
      canvas.transform.scaledPosition = { x: 0, y: 0 };
      canvas.transform.scale = 1;

      // jsdom gives nothing a size.
      vi.spyOn(element.querySelector('cx-canvas')!, 'getBoundingClientRect').mockReturnValue(
        DOMRect.fromRect({ width: 1000, height: 600 }),
      );
      const { store, injector } = registry.active()!;
      const id = injector.get(DocumentFindings).all()[0]!.elementId!;
      const box = store.kind.layout(store.model()).elements.get(id)!;

      await click('[data-action=problems]');
      await click('.finding');

      expect(injector.get(Selection).ids()).toEqual([id]);
      await vi.waitFor(() =>
        expect(canvas.transform.position).toEqual({
          x: (1000 - box.width) / 2 - box.x,
          y: (600 - box.height) / 2 - box.y,
        }),
      );
    });

    it('closes the list with Escape', async () => {
      await open('Boxes', 'bad');
      await click('[data-action=problems]');

      element
        .querySelector('.finding')!
        .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await settle();

      expect(element.querySelector('[role=dialog]')).toBeNull();
    });
  });

  describe('the look of the menu buttons', () => {
    beforeEach(() => setUp());
    // The choice of the grid is stored, and the other spec files share the storage.
    afterEach(() => localStorage.clear());

    const button = (id: string) => element.querySelector<HTMLElement>(`[data-action=${id}]`)!;

    it('marks the grid button while the grid is shown, and says so in its name', async () => {
      await open('Boxes', 'fine');
      expect(button('grid').hasAttribute('data-on')).toBe(true);
      expect(button('grid').getAttribute('aria-label')).toBe('Grid: shown, normal');

      await click('[data-action=grid]');
      expect(button('grid').getAttribute('aria-expanded')).toBe('true');
      await click('[data-grid=shown]');

      expect(button('grid').hasAttribute('data-on')).toBe(false);
      expect(button('grid').getAttribute('aria-label')).toBe('Grid: hidden');
    });

    it('shows a check mark without findings, and a warning sign with their number', async () => {
      const sign = () => button('problems').querySelector('path')!.getAttribute('d');
      const document = await open('Boxes', 'fine');
      const ok = sign();
      expect(button('problems').querySelector('.count')).toBeNull();

      document.store.apply(() => ({ title: 'Boxes', boxes: ['bad'] }));
      await settle();

      expect(sign()).not.toBe(ok);
      expect(button('problems').querySelector('.count')!.textContent).toBe('1');
    });
  });

  describe('export', () => {
    const rows = () => [...element.querySelectorAll<HTMLElement>('cx-export-menu li')];
    const offered = () =>
      rows().map((row) => [
        row.dataset['file'],
        [...row.querySelectorAll('button')].map((button) => button.dataset['export']),
      ]);

    it('offers SVG, PNG and each file of the exporters, texts also to copy', async () => {
      await setUp({ files: { 'a.boxes': 'a\nx\ny' }, abilities: ['files'] });
      host.pickNext('a.boxes');
      const [file] = (await host.open({ filters: [] }))!;
      await registry.open(editor, {
        model: { title: 'a', boxes: ['x'] },
        name: file!.ref.name,
        file: file!.ref,
      });
      await settle();

      await click('[data-action=export]');

      expect(offered()).toEqual([
        ['a.svg', ['save', 'copy']],
        ['a.png', ['save']],
        ['a.txt', ['save', 'copy']],
        ['a.bin', ['save']],
      ]);
      // The exporter that fails is reported and leaves the others alone.
      expect(element.querySelector('.messages')?.textContent).toContain(
        'Broken could not be made: No luck.',
      );
    });

    it.each([
      ['Order 2.0', 'Order 2.0'],
      ['order.uml.yaml', 'order'],
      ['order.boxes', 'order'],
    ])('names the exports of %s without a file %s', async (name, baseName) => {
      await setUp();
      await registry.open(editor, { model: { title: name, boxes: ['x'] }, name });
      await settle();

      await click('[data-action=export]');

      expect(offered()[0]?.[0]).toBe(`${baseName}.svg`);
    });

    describe('of the selection', () => {
      const toggle = () => element.querySelector<HTMLInputElement>('[data-export=selection]');
      const files = () => offered().map(([name]) => name);
      /** Takes the selected boxes; draws each box it is given. */
      const withPart: DiagramKind<Boxes> = {
        ...kind,
        svg: (model: Boxes) => `<svg>${model.boxes.join()}</svg>`,
        part: (model: Boxes, ids: readonly string[]) => {
          const boxes = model.boxes.filter((box) => ids.includes(box));
          return boxes.length > 0 ? { ...model, boxes } : undefined;
        },
      };
      const openWith = async (diagramKind: DiagramKind<Boxes>, selected: readonly string[]) => {
        const module = await editor.load();
        const document = registry.openLoaded(
          { ...module, kind: diagramKind },
          { model: { title: 'a', boxes: ['x', 'y'] }, name: 'a' },
        );
        await settle();
        document.injector.get(Selection).set(selected);
        await settle();
        await click('[data-action=export]');
        return document;
      };

      beforeEach(() => setUp());

      it('exports only the selection as SVG and PNG, and changes nothing', async () => {
        const document = await openWith(withPart, ['y']);
        const model = document.store.model();
        expect(toggle()!.checked).toBe(false);
        expect(files()).toEqual(['a.svg', 'a.png', 'a.txt', 'a.bin']);

        await click('[data-export=selection]');
        expect(files()).toEqual(['a-selection.svg', 'a-selection.png', 'a.txt', 'a.bin']);
        await click('[data-file="a-selection.svg"] [data-export=save]');
        await click('[data-action=export]');
        // The choice is made anew each time.
        expect(toggle()!.checked).toBe(false);
        await click('[data-export=selection]');
        await click('[data-file="a-selection.png"] [data-export=save]');

        expect(host.exported[0]).toEqual({
          name: 'a-selection.svg',
          mediaType: 'image/svg+xml',
          content: '<svg>y</svg>',
        });
        expect(drawn).toEqual(['<svg>y</svg>']);
        expect(document.store.model()).toBe(model);
        expect(document.store.canUndo()).toBe(false);
      });

      it.each([
        ['without a selection', withPart, []],
        ['for a selection without a part', withPart, ['gone']],
        ['for a kind without parts', kind, ['y']],
      ])('is not offered %s', async (_, diagramKind, selected) => {
        await openWith(diagramKind, selected);

        expect(toggle()).toBeNull();
        expect(files()).toEqual(['a.svg', 'a.png', 'a.txt', 'a.bin']);
      });

      it('closes the menu when the selection changes', async () => {
        const document = await openWith(withPart, ['y']);

        document.injector.get(Selection).set(['x']);
        await settle();

        expect(element.querySelector('[role=dialog]')).toBeNull();
      });
    });

    it('downloads and copies the chosen file', async () => {
      await setUp();
      await open('a', 'x', 'y');

      await click('[data-action=export]');
      await click('[data-file="a.txt"] [data-export=save]');
      expect(drawn).toEqual([]);
      await click('[data-action=export]');
      await click('[data-file="a.png"] [data-export=save]');

      expect(host.exported).toEqual([
        { name: 'a.txt', mediaType: 'text/plain', content: 'x,y' },
        { name: 'a.png', mediaType: 'image/png', content: new Uint8Array([137]) },
      ]);
      expect(drawn).toEqual(['<svg id="drawing"/>']);

      await click('[data-action=export]');
      await click('[data-file="a.svg"] [data-export=copy]');

      expect(host.clipboard).toEqual({ text: '<svg id="drawing"/>' });
      expect(element.querySelector('[role=status]')?.textContent?.trim()).toBe(
        'a.svg was copied to the clipboard.',
      );
      expect(
        element.querySelector('[data-file="a.svg"] [data-export=copy]')?.textContent?.trim(),
      ).toBe('Copied');
    });

    it('says that a picture was reduced, and only then', async () => {
      await setUp();
      const document = await open('a', 'x');

      await click('[data-action=export]');
      await click('[data-file="a.png"] [data-export=save]');
      expect(document.store.notice()).toBeNull();

      reducedTo = 0.4694;
      await click('[data-action=export]');
      await click('[data-file="a.png"] [data-export=save]');
      expect(document.store.notice()).toBe(
        '"a.png" is reduced to 0.47 times the size of the SVG instead of 2, to stay within 16384 px per side.',
      );
    });

    it('reports a file that could not be saved', async () => {
      await setUp();
      await open('a', 'x');
      await click('[data-action=export]');
      host.failNextWrite('no-space');

      await click('[data-file="a.svg"] [data-export=save]');

      expect(element.textContent).toContain('"a.svg" could not be saved');
    });

    it('offers only copying where the host has no files', async () => {
      await setUp({ abilities: [] });
      await open('a', 'x');

      await click('[data-action=export]');

      expect(offered()).toEqual([
        ['a.svg', ['copy']],
        ['a.txt', ['copy']],
      ]);
    });

    it('closes when the model changes', async () => {
      await setUp();
      const document = await open('a', 'x');
      await click('[data-action=export]');

      document.store.apply((model) => ({ ...(model as Boxes), boxes: [] }));
      await settle();

      expect(rows()).toHaveLength(0);
    });
  });

  describe('new dialog', () => {
    beforeEach(() => {
      localStorage.clear();
      return setUp();
    });
    afterEach(() => localStorage.clear());

    const dialog = () => element.querySelector<HTMLDialogElement>('cx-new-dialog dialog');
    const radios = () => [
      ...element.querySelectorAll<HTMLInputElement>('cx-new-dialog input[type=radio]'),
    ];
    const heading = () => element.querySelector('cx-new-dialog h3')?.textContent;

    it('lists the kinds, shows the first one and starts from an empty document', async () => {
      await click('[data-file=new]');

      expect(dialog()?.open).toBe(true);
      expect(radios().map((radio) => [radio.closest('label')?.textContent, radio.checked])).toEqual(
        [
          [editor.label, true],
          ['plain list', false],
        ],
      );
      expect(document.activeElement).toBe(radios()[0]);
      expect(heading()).toBe(editor.label);
      expect(element.querySelector('cx-new-dialog p')?.textContent).toBe('Boxes in a row.');

      await click('[data-start=empty]');

      expect(dialog()).toBeNull();
      expect(registry.active()?.store.name()).toBe('Untitled');
      expect(registry.active()?.store.model()).toEqual({ title: 'Untitled', boxes: ['a', 'b'] });
    });

    it('lists the samples of the kind with title and description, and starts from one', async () => {
      await click('[data-file=new]');
      const samples = [...element.querySelectorAll('cx-new-dialog [data-start=sample]')];
      expect(samples.map((s) => [...s.children].map((c) => c.textContent))).toEqual([
        ['One box', 'A single box.'],
        ['Three boxes', 'Three in a row.'],
      ]);

      (samples[1] as HTMLButtonElement).click();
      await settle();

      expect(registry.active()?.store.name()).toBe('Three boxes');
      expect(registry.active()?.store.model()).toEqual({ title: 'Three', boxes: ['x', 'y', 'z'] });
    });

    it('shows only what the chosen kind offers', async () => {
      await click('[data-file=new]');
      radios()[1]!.click();
      await settle();

      expect(heading()).toBe('plain list');
      expect(element.querySelector('cx-new-dialog p')).toBeNull();
      expect(element.querySelectorAll('cx-new-dialog [data-start=sample]')).toHaveLength(0);
      expect(element.querySelector('cx-new-dialog [data-start=empty]')?.textContent?.trim()).toBe(
        'Empty plain list',
      );
    });

    it('changes the kind with the select field of narrow windows too', async () => {
      await click('[data-file=new]');
      const select = element.querySelector<HTMLSelectElement>('cx-new-dialog select')!;
      select.selectedIndex = 1;
      select.dispatchEvent(new Event('change'));
      await settle();

      expect(heading()).toBe('plain list');
      expect(radios().map(({ checked }) => checked)).toEqual([false, true]);
    });

    it('opens with the kind a document was last made of, not with one only looked at', async () => {
      await click('[data-file=new]');
      radios()[1]!.click();
      await settle();
      await click('cx-new-dialog .actions button');
      await click('[data-file=new]');
      expect(heading()).toBe(editor.label);

      radios()[1]!.click();
      await settle();
      await click('[data-start=empty]');
      registry.close(registry.active()!.id);
      await settle();
      await click('[data-file=new]');

      expect(heading()).toBe('plain list');
      expect(document.activeElement).toBe(radios()[1]);
    });

    it('opens with the first kind when the last one is not registered', async () => {
      localStorage.setItem(LAST_KIND_STORAGE_KEY, 'gone');

      await click('[data-file=new]');

      expect(heading()).toBe(editor.label);
    });

    it('makes nothing when it is cancelled', async () => {
      await click('[data-file=new]');

      dialog()!.dispatchEvent(new Event('cancel', { cancelable: true }));
      await settle();

      expect(dialog()).toBeNull();
      expect(registry.documents()).toEqual([]);
    });
  });
});

describe('svgToPng', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  /** `svgToPng` of an image of this size, with what it did on the canvas. */
  const draw = async (width: number, height: number) => {
    const calls: unknown[] = [];
    vi.stubGlobal(
      'Image',
      class {
        readonly naturalWidth = width;
        readonly naturalHeight = height;
        src = '';
        decode = async () => {};
      },
    );
    const context = {
      fillStyle: '',
      fillRect: (...args: number[]) => calls.push(['fill', context.fillStyle, ...args]),
      drawImage: (_: unknown, ...args: number[]) => calls.push(['draw', ...args]),
    };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as never);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done) => {
      done({ arrayBuffer: async () => new Uint8Array([1, 2]).buffer } as Blob);
    });
    return { png: await svgToPng('<svg/>'), calls };
  };

  it('draws the SVG at twice its size on white', async () => {
    const { png, calls } = await draw(100, 40);

    expect(png).toEqual({ content: new Uint8Array([1, 2]) });
    expect(calls).toEqual([
      ['fill', '#ffffff', 0, 0, 200, 80],
      ['draw', 0, 0, 200, 80],
    ]);
  });

  it('reduces a large drawing to the longest side of a PNG', async () => {
    const { png, calls } = await draw(65_536, 1_000);

    expect(png.reducedTo).toBe(0.25);
    expect(calls).toEqual([
      ['fill', '#ffffff', 0, 0, 16_384, 250],
      ['draw', 0, 0, 16_384, 250],
    ]);
  });
});
