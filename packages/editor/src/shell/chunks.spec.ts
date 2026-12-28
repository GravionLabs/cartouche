// What happens while a chunk is on its way, and when it does not arrive.
import { ApplicationRef } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { DocumentRegistry } from '../documents/document-registry';
import {
  type DiagramEditorKind,
  type DiagramEditorModule,
  provideEditorKinds,
} from '../documents/editor-kind';
import { type Boxes, boxEditor, boxKind } from '../documents/testing-kind';
import { HOST } from '../host/host-token';
import { MemoryHost } from '../host/memory-host';
import { CODE_EDITOR_FACTORY, type CodeEditorFactory } from '../source/code-editor';
import { SourcePanel } from '../source/source-panel';
import { DocumentFiles } from './document-files';
import { ExportMenu } from './export-menu';
import { EXPORT_MENU, TOOLBAR_MENUS } from './menu-loaders';
import { NewDialog } from './new-dialog';
import { NEW_DIALOG } from './new-dialog-loader';
import { TestingProgram } from './testing-program';
import { SOURCE_PANEL } from './source-panel-loader';
import { ToolbarMenus } from './toolbar-menus';
import { MemoryStorage, provideMemoryStorage } from '../testing/memory-storage';

// jsdom has no ResizeObserver; f-flow uses it to track node sizes.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

const lost = () => Promise.reject(new TypeError('Failed to fetch dynamically imported module'));

describe('chunks that are loaded later', () => {
  let host: MemoryHost;
  let fixture: ComponentFixture<TestingProgram>;
  let element: HTMLElement;
  let registry: DocumentRegistry;
  // A text says of which kind it is, which that of a box diagram does not.
  const kind = {
    ...boxKind,
    parse: (text: string) => ({ model: JSON.parse(text) as Boxes, notes: [] }),
  };
  const text = (title: string) => JSON.stringify({ kind: 'boxes', title, boxes: [] });
  const boxes = async () => ({ ...(await boxEditor.load()), kind });
  const load = vi.fn<() => Promise<DiagramEditorModule<Boxes>>>();
  const editor: DiagramEditorKind<Boxes> = { ...boxEditor, load };
  const panel = vi.fn<() => Promise<typeof SourcePanel>>(async () => SourcePanel);
  const dialog = vi.fn<() => Promise<typeof NewDialog>>(async () => NewDialog);
  const toolbarMenus = vi.fn<() => Promise<typeof ToolbarMenus>>(async () => ToolbarMenus);
  const exportMenu = vi.fn<() => Promise<typeof ExportMenu>>(async () => ExportMenu);
  const codeEditor = vi.fn<CodeEditorFactory>(async () => ({
    setText: () => {},
    showError: () => {},
    mark: () => {},
    scrollTo: () => {},
    reveal: () => {},
    destroy: () => {},
  }));

  const start = async () => {
    registry = TestBed.inject(DocumentRegistry);
    fixture = TestBed.createComponent(TestingProgram);
    element = fixture.nativeElement;
    await settle();
  };

  let storage: MemoryStorage;

  beforeEach(async () => {
    storage = new MemoryStorage();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    load.mockReset().mockImplementation(boxes);
    panel.mockClear();
    dialog.mockClear();
    toolbarMenus.mockClear();
    exportMenu.mockClear();
    codeEditor.mockClear();
    host = new MemoryHost({ files: { 'a.boxes': text('t') } });
    TestBed.configureTestingModule({
      providers: [
        provideMemoryStorage(storage),
        { provide: HOST, useValue: host },
        provideEditorKinds(editor),
        { provide: SOURCE_PANEL, useValue: panel },
        { provide: NEW_DIALOG, useValue: dialog },
        { provide: TOOLBAR_MENUS, useValue: toolbarMenus },
        { provide: EXPORT_MENU, useValue: exportMenu },
        { provide: CODE_EDITOR_FACTORY, useValue: codeEditor },
      ],
    });
    // A test that needs drafts writes them before it starts the program.
    await start();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
    await TestBed.inject(ApplicationRef).whenStable();
  };
  const click = async (selector: string) => {
    element.querySelector<HTMLButtonElement>(selector)!.click();
    await settle();
  };
  const create = async () => {
    await click('[data-file=new]');
    await click('[data-start=empty]');
  };
  const names = () => registry.documents().map((document) => document.store.name());

  it('makes each new document that is asked for while the chunk is loading', async () => {
    const module = await boxes();
    let arrive!: () => void;
    const loading = new Promise<DiagramEditorModule<Boxes>>((resolve) => {
      arrive = () => resolve(module);
    });
    load.mockImplementation(() => loading);

    const both = [registry.create(editor), registry.create(editor)];
    expect(names()).toEqual([]);
    arrive();
    await Promise.all(both);

    expect(names()).toEqual(['Untitled', 'Untitled 2']);
  });

  it('says that a new document could not be made, and makes it when tried again', async () => {
    load.mockImplementationOnce(lost);

    await create();

    expect(element.querySelector('[role=alert]')?.textContent).toContain('could not be created');
    expect(names()).toEqual([]);

    await click('[data-retry]');

    expect(element.querySelector('[role=alert]')).toBeNull();
    expect(names()).toEqual(['Untitled']);
  });

  it('says that the dialog for new documents could not be loaded, and loads it when tried again', async () => {
    dialog.mockImplementationOnce(lost);

    await click('[data-file=new]');

    expect(element.querySelector('cx-lazy [role=alert]')?.textContent).toContain(
      'The dialog could not be loaded.',
    );

    await click('cx-lazy [data-retry]');

    expect(element.querySelector('cx-lazy [role=alert]')).toBeNull();
    expect(element.querySelector('cx-new-dialog')).not.toBeNull();
  });

  it('is not stable before a slow chunk has arrived or failed', async () => {
    const app = TestBed.inject(ApplicationRef);
    const slow = <T>(result: () => Promise<T>) =>
      new Promise<void>((resolve) => setTimeout(resolve, 100)).then(result);
    dialog.mockImplementationOnce(() => slow(lost));

    element.querySelector<HTMLButtonElement>('[data-file=new]')!.click();
    await app.whenStable();

    expect(element.querySelector('cx-lazy [role=alert]')).not.toBeNull();

    dialog.mockImplementationOnce(() => slow(async () => NewDialog));
    element.querySelector<HTMLButtonElement>('cx-lazy [data-retry]')!.click();
    await app.whenStable();

    expect(element.querySelector('cx-new-dialog')).not.toBeNull();
  });

  it('says that a file could not be opened, and opens it when tried again', async () => {
    load.mockImplementationOnce(lost);
    host.pickNext('a.boxes');

    await TestBed.inject(DocumentFiles).open();
    await settle();

    expect(element.querySelector('.messages [role=alert]')?.textContent).toContain(
      '"a.boxes" could not be opened: A part of the editor could not be loaded.',
    );
    expect(names()).toEqual([]);

    await click('.messages [data-retry]');

    expect(element.querySelector('.messages')).toBeNull();
    expect(names()).toEqual(['a.boxes']);
  });

  it('keeps a draft whose editor could not be loaded, for another try', async () => {
    TestBed.resetTestingModule();
    await host.drafts!.write({
      id: 'old',
      name: 'Old',
      content: text('old'),
      savedAt: '2026-12-01T00:00:00Z',
    });
    TestBed.configureTestingModule({
      providers: [
        provideMemoryStorage(storage),
        { provide: HOST, useValue: host },
        provideEditorKinds(editor),
      ],
    });
    load.mockImplementationOnce(lost);

    await start();

    expect(element.querySelector('cx-draft-banner [role=alert]')?.textContent).toContain(
      'A part of the editor could not be loaded.',
    );
    expect(names()).toEqual([]);

    await click('[data-draft=retry]');

    expect(names()).toEqual(['Old']);
    expect(element.querySelector('cx-draft-banner [role=alert]')).toBeNull();
  });

  it('says that the source panel could not be loaded, and loads it when tried again', async () => {
    await create();
    panel.mockImplementationOnce(lost);

    await click('.source-toggle');

    expect(element.querySelector('cx-source-panel')).toBeNull();
    expect(element.querySelector('cx-lazy [role=alert]')?.textContent).toContain(
      'The source panel could not be loaded.',
    );

    await click('cx-lazy [data-retry]');

    expect(element.querySelector('cx-lazy [role=alert]')).toBeNull();
    expect(element.querySelector('cx-source-panel')).not.toBeNull();

    await click('.source-toggle');
    expect(element.querySelector('cx-source-panel')).toBeNull();
  });

  it.each([
    {
      menu: 'the menus of the toolbar',
      loader: toolbarMenus,
      said: 'The menus of the toolbar could not be loaded.',
      shown: 'cx-toolbar-menus cx-grid-menu',
    },
    {
      menu: 'the export menu',
      loader: exportMenu,
      said: 'The export menu could not be loaded.',
      shown: 'cx-export-menu [data-action=export]',
    },
  ])('says that $menu could not be loaded, and loads it when tried again', async (part) => {
    part.loader.mockImplementationOnce(lost);

    await create();

    expect(element.querySelector('cx-lazy [role=alert]')?.textContent).toContain(part.said);
    expect(element.querySelector(part.shown)).toBeNull();

    await click('cx-lazy [data-retry]');

    expect(element.querySelector('cx-lazy [role=alert]')).toBeNull();
    expect(element.querySelector(part.shown)).not.toBeNull();
  });

  it('loads the text editor of the source panel again when tried again', async () => {
    await create();
    codeEditor.mockImplementationOnce(lost);

    await click('.source-toggle');
    await click('cx-source-panel [data-retry]');

    expect(codeEditor).toHaveBeenCalledTimes(2);
    expect(element.querySelector('cx-source-panel [role=alert]')).toBeNull();
  });
});
