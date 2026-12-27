import { ApplicationRef, Component, type Type } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { DocumentRegistry, type OpenDocument } from '../documents/document-registry';
import type { DocumentStore } from '../documents/document-store';
import { provideEditorKinds } from '../documents/editor-kind';
import { SETTINGS_TAB } from '../documents/settings-tab';
import { addBox, boxEditor, type Boxes } from '../documents/testing-kind';
import { Selection } from '../documents/view-state';
import { HOST } from '../host/host-token';
import { MemoryHost } from '../host/memory-host';
import { MenuCommands } from './menu-commands';
import { TestingProgram } from './testing-program';

// jsdom has no ResizeObserver; f-flow uses it to track node sizes.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

@Component({ selector: 'cx-fake-settings', template: 'The settings' })
class FakeSettings {}

describe('the settings tab', () => {
  let fixture: ComponentFixture<TestingProgram>;
  let element: HTMLElement;
  let registry: DocumentRegistry;
  let host: MemoryHost;
  let documents: OpenDocument[];
  let load: () => Promise<Type<unknown>>;

  beforeEach(async () => {
    host = new MemoryHost();
    load = vi.fn<() => Promise<Type<unknown>>>(async () => FakeSettings);
    TestBed.configureTestingModule({
      providers: [
        { provide: HOST, useValue: host },
        { provide: SETTINGS_TAB, useValue: { label: 'Settings', load: () => load() } },
        provideEditorKinds(boxEditor),
      ],
    });
    registry = TestBed.inject(DocumentRegistry);
    fixture = TestBed.createComponent(TestingProgram);
    element = fixture.nativeElement;
    document.body.append(element);
    documents = [await registry.create(boxEditor), await registry.create(boxEditor)];
    await settle();
  });

  afterEach(() => element.remove());

  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
    await TestBed.inject(ApplicationRef).whenStable();
  };
  const press = async (key: string, init: KeyboardEventInit = {}) => {
    const event = new KeyboardEvent('keydown', {
      key,
      bubbles: true,
      cancelable: true,
      ...init,
    });
    (document.activeElement ?? document.body).dispatchEvent(event);
    await settle();
    return event;
  };
  const open = () => press(',', { ctrlKey: true });
  const tabs = () => [...element.querySelectorAll<HTMLElement>('cx-document-tabs [role=tab]')];
  const names = () => tabs().map((tab) => tab.textContent?.trim());
  const settings = () => element.querySelector('cx-fake-settings');
  const canvas = () => element.querySelector('cx-box-canvas');
  const command = (id: string) =>
    TestBed.inject(MenuCommands)
      .commands()
      .find((one) => one.id === id);

  it('opens once with Mod+, after the document tabs, in place of the editor', async () => {
    expect(settings()).toBeNull();

    expect((await open()).defaultPrevented).toBe(true);
    await open();

    expect(names()).toEqual(['Untitled', 'Untitled 2', 'Settings']);
    expect(tabs()[2]!.getAttribute('aria-selected')).toBe('true');
    expect(element.querySelectorAll('cx-fake-settings')).toHaveLength(1);
    expect(canvas()).toBeNull();
    expect(registry.active()).toBeNull();
    expect(registry.current()).toBe(documents[1]);
  });

  it('opens with its command, also without a document', async () => {
    documents.forEach(({ id }) => registry.close(id));
    await settle();

    command('settings')!.run();
    await settle();

    expect(names()).toEqual(['Settings']);
    expect(settings()).not.toBeNull();
    expect(element.textContent).not.toContain('No document is open.');

    await press('w', { altKey: true, code: 'KeyW' });

    expect(tabs()).toEqual([]);
    expect(settings()).toBeNull();
    expect(element.textContent).toContain('No document is open.');
  });

  it('is no document: never dirty or counted as unsaved', async () => {
    await open();

    expect(registry.documents()).toEqual(documents);
    expect(registry.anyDirty()).toBe(false);
    expect(tabs()[2]!.getAttribute('aria-label')).not.toContain('unsaved');
  });

  it('closes like a tab, without asking, and shows the last document', async () => {
    (documents[1]!.store as DocumentStore<Boxes>).apply(addBox('c'));
    registry.activate(documents[0]!.id);
    await open();

    tabs()[2]!.focus();
    await press('Delete');

    expect(names()).toEqual(['Untitled', 'Untitled 2']);
    expect(registry.active()).toBe(documents[1]);
    expect(canvas()).not.toBeNull();
    expect(host.questions).toEqual([]);
  });

  it('is left and taken by a click and by the keys of the tabs, staying open', async () => {
    await open();

    // The tab of the document that was shown before.
    tabs()[1]!.click();
    await settle();
    expect(registry.active()).toBe(documents[1]);
    expect(settings()).toBeNull();
    expect(names()).toContain('Settings');

    await press('PageDown', { altKey: true, code: 'PageDown' });
    expect(registry.settingsShown()).toBe(true);
    await press('PageDown', { altKey: true, code: 'PageDown' });
    expect(registry.active()).toBe(documents[0]);
    await press('9', { altKey: true, code: 'Digit9' });
    expect(registry.settingsShown()).toBe(true);
    await press('2', { altKey: true, code: 'Digit2' });
    expect(registry.active()).toBe(documents[1]);

    await open();
    command('tab-previous')!.run();
    await settle();
    expect(registry.active()).toBe(documents[1]);
    command('tab-next')!.run();
    await settle();
    expect(registry.settingsShown()).toBe(true);
    command('tab-close')!.run();
    await settle();
    expect(registry.settingsOpen()).toBe(false);
  });

  it('gives way to a new document and stays behind one that is only restored', async () => {
    await open();
    registry.openLoaded(
      documents[0]!.module,
      { model: { title: 'r', boxes: [] }, name: 'r' },
      true,
    );
    registry.activate(documents[0]!.id, true);
    expect(registry.settingsShown()).toBe(true);

    await registry.create(boxEditor);

    expect(registry.settingsShown()).toBe(false);
    expect(registry.settingsOpen()).toBe(true);
  });

  it('keeps a document that is closed behind it from being shown', async () => {
    await open();

    registry.close(documents[1]!.id);
    await settle();

    expect(settings()).not.toBeNull();
    expect(registry.current()).toBe(documents[0]);
    expect(canvas()).toBeNull();
  });

  it('lets no shortcut of a diagram act on the hidden document', async () => {
    const store = documents[1]!.store as DocumentStore<Boxes>;
    store.apply(addBox('c'));
    documents[1]!.injector.get(Selection).set(['a']);
    await open();
    const save = vi.spyOn(host, 'saveAs');

    for (const [key, init] of [
      ['z', { ctrlKey: true }],
      ['Delete', {}],
      ['a', { ctrlKey: true }],
      ['s', { ctrlKey: true }],
    ] as const) {
      await press(key, init);
    }

    expect(store.model().boxes).toEqual(['a', 'b', 'c']);
    expect(documents[1]!.injector.get(Selection).ids()).toEqual(['a']);
    expect(save).not.toHaveBeenCalled();
    for (const id of ['undo', 'redo']) expect(command(id)!.enabled).toBe(false);
    for (const id of ['save', 'save-as', 'fit', 'zoom-in']) expect(command(id)).toBeUndefined();
    const listed = element.querySelector('cx-shortcuts-dialog')!.textContent;
    expect(listed).toContain('Close the tab');
    expect(listed).toContain('Settings');
    expect(listed).not.toContain('Delete the selection');
  });

  it('says so when its chunk does not arrive, and offers to try again', async () => {
    load = vi.fn<() => Promise<Type<unknown>>>(async () => {
      throw new Error('offline');
    });
    await open();

    expect(element.querySelector('[role=alert]')?.textContent).toContain(
      'The settings could not be loaded.',
    );
  });
});
