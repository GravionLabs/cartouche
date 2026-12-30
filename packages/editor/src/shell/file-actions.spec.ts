import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { DocumentRegistry } from '../documents/document-registry';
import { type DiagramEditorKind, provideEditorKinds } from '../documents/editor-kind';
import { addBox, boxEditor, type Boxes } from '../documents/testing-kind';
import { HOST_ABILITIES } from '../host/host';
import { HOST } from '../host/host-token';
import { MemoryHost } from '../host/memory-host';
import { FileActions } from './file-actions';

describe('FileActions', () => {
  afterEach(() => document.body.replaceChildren());

  it('fills Save with the main color only while the document has unsaved changes', async () => {
    TestBed.configureTestingModule({
      providers: [{ provide: HOST, useValue: new MemoryHost() }, provideEditorKinds(boxEditor)],
    });
    const registry = TestBed.inject(DocumentRegistry);
    const fixture = TestBed.createComponent(FileActions);
    const settle = () => TestBed.inject(ApplicationRef).whenStable();
    const save = () =>
      (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('[data-file=save]')!;
    const filled = () => !save().classList.contains('hx-button-text');

    await registry.create(boxEditor);
    await settle();
    expect(filled()).toBe(false);

    const store = registry.active()!.store;
    store.apply((model) => addBox('one')(model as Boxes));
    await settle();
    expect(filled()).toBe(true);
    expect(save().classList).not.toContain('hx-button-secondary');

    store.undo();
    await settle();
    expect(filled()).toBe(false);
  });

  const further = {
    ...boxEditor,
    imports: [
      { label: 'Zed', patterns: ['*.zed'] },
      { label: 'Further', patterns: ['*.further', '*compose.yaml'] },
    ],
  };
  const setUp = async (
    kinds: readonly DiagramEditorKind[] = [further],
    host = new MemoryHost(),
  ) => {
    TestBed.configureTestingModule({
      providers: [{ provide: HOST, useValue: host }, provideEditorKinds(...kinds)],
    });
    const fixture = TestBed.createComponent(FileActions);
    const element = fixture.nativeElement as HTMLElement;
    document.body.append(element);
    const settle = () => TestBed.inject(ApplicationRef).whenStable();
    await settle();
    const button = () => element.querySelector<HTMLButtonElement>('[data-file=import]');
    const items = () => [...element.querySelectorAll<HTMLElement>('[role=menuitem]')];
    const press = async (key: string) => {
      document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      await settle();
    };
    const openMenu = async () => {
      button()!.click();
      await settle();
    };
    return { host, element, button, items, press, openMenu, settle };
  };

  it('has Import directly after Open, with the formats of the kinds and their endings', async () => {
    const { element, button, items, openMenu } = await setUp();

    const actions = [...element.querySelectorAll<HTMLElement>('[data-file]')];
    expect(actions.map((action) => action.dataset['file'])).toEqual(['new', 'open', 'import']);
    expect(button()!.textContent?.trim()).toBe('Import…');
    expect(button()!.getAttribute('aria-expanded')).toBe('false');

    await openMenu();

    expect(button()!.getAttribute('aria-expanded')).toBe('true');
    expect(items().map((item) => item.textContent?.replace(/\s+/g, ' ').trim())).toEqual([
      'Further .further, compose.yaml',
      'Zed .zed',
    ]);
  });

  it('asks for files of the chosen format, and closes the menu', async () => {
    const load = vi.fn<DiagramEditorKind['load']>(() => boxEditor.load());
    const { host, button, items, openMenu, settle } = await setUp([{ ...further, load }]);
    const open = vi.spyOn(host, 'open');
    await openMenu();

    items()[1]!.click();
    await settle();

    expect(open).toHaveBeenCalledWith(
      expect.objectContaining({ filters: [{ description: 'Zed', patterns: ['*.zed'] }] }),
    );
    expect(items()).toEqual([]);
    expect(document.activeElement).toBe(button());
    // Nothing was picked, so no chunk of a kind was needed.
    expect(load).not.toHaveBeenCalled();
  });

  it('moves through the menu with the arrows, and Escape gives the focus back', async () => {
    const { button, items, press, openMenu } = await setUp();
    await openMenu();
    const [first, second] = items();
    expect(document.activeElement).toBe(first);

    await press('ArrowDown');
    expect(document.activeElement).toBe(second);
    await press('ArrowDown');
    expect(document.activeElement).toBe(first);
    await press('ArrowUp');
    expect(document.activeElement).toBe(second);

    await press('Escape');

    expect(items()).toEqual([]);
    expect(document.activeElement).toBe(button());
  });

  it('closes the menu at a press elsewhere', async () => {
    const { items, openMenu, settle } = await setUp();
    await openMenu();

    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    await settle();

    expect(items()).toEqual([]);
  });

  it('has no Import while no kind reads a foreign file', async () => {
    const { button } = await setUp([boxEditor]);

    expect(button()).toBeNull();
  });

  it('has no Import where the host has no files', async () => {
    const abilities = HOST_ABILITIES.filter((ability) => ability === 'document-session');
    const { button } = await setUp([further], new MemoryHost({ abilities }));

    expect(button()).toBeNull();
  });
});
