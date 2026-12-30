import { ApplicationRef, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideEditorKinds } from '../documents/editor-kind';
import { boxEditor } from '../documents/testing-kind';
import { HOST } from '../host/host-token';
import { MemoryHost } from '../host/memory-host';
import { MenuCommands } from './menu-commands';
import { Shell } from './shell';

// jsdom has no ResizeObserver; f-flow uses it to track node sizes.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

describe('the commands of the editor', () => {
  const setUp = async () => {
    const host = new MemoryHost({ abilities: [] });
    TestBed.configureTestingModule({
      providers: [{ provide: HOST, useValue: host }, provideEditorKinds(boxEditor)],
    });
    const commands = TestBed.inject(MenuCommands);
    const before = commands.commands();
    const fixture = TestBed.createComponent(Shell);
    await TestBed.inject(ApplicationRef).whenStable();
    return { host, commands, before, fixture };
  };
  const press = (init: KeyboardEventInit, target: Element = document.body) => {
    const event = new KeyboardEvent('keydown', {
      key: 'k',
      bubbles: true,
      cancelable: true,
      ...init,
    });
    target.dispatchEvent(event);
    return event;
  };

  it('are there while the frame is, also without a native menu', async () => {
    const { host, commands, before, fixture } = await setUp();

    expect(before).toEqual([]);
    expect(commands.commands().map(({ id }) => id)).toContain('new:boxes');
    expect(host.commands).toEqual([]);
    fixture.destroy();
    expect(commands.commands()).toEqual([]);
  });

  it('list those of the frame under View, as they are now, until it takes them back', async () => {
    const { commands, fixture } = await setUp();
    const possible = signal(false);
    const run = vi.fn<() => void>();
    const palette = () => commands.commands().find(({ id }) => id === 'palette');
    const toggle = () => commands.commands().find(({ id }) => id === 'toggle-sidebar');

    const remove = commands.addFrame(() => [
      { id: 'palette', label: 'Command Palette', run },
      { id: 'toggle-sidebar', label: 'Toggle Sidebar', enabled: possible(), run },
    ]);
    expect(palette()).toMatchObject({ group: 'View', shortcut: 'Mod+K', enabled: true });
    expect(toggle()).toMatchObject({ label: 'Toggle Sidebar', enabled: false });
    possible.set(true);
    expect(toggle()?.enabled).toBe(true);
    toggle()!.run();
    expect(run).toHaveBeenCalledOnce();

    remove();
    expect(palette()).toBeUndefined();
    expect(toggle()).toBeUndefined();
    fixture.destroy();
  });

  it('have Import per format under File, after Open', async () => {
    const host = new MemoryHost();
    const editor = {
      ...boxEditor,
      imports: [
        { label: 'Zed', patterns: ['*.zed'] },
        { label: 'Further', patterns: ['*.further'] },
      ],
    };
    TestBed.configureTestingModule({
      providers: [{ provide: HOST, useValue: host }, provideEditorKinds(editor)],
    });
    const commands = TestBed.inject(MenuCommands);
    const fixture = TestBed.createComponent(Shell);
    await TestBed.inject(ApplicationRef).whenStable();
    const open = vi.spyOn(host, 'open');

    const file = commands.commands().filter(({ group }) => group === 'File');
    const at = file.findIndex(({ id }) => id === 'open');
    const after = file.slice(at + 1).filter(({ id }) => id !== 'open-folder');
    expect(after.slice(0, 2).map(({ label }) => label)).toEqual(['Import Further…', 'Import Zed…']);
    after[1]!.run();

    expect(open).toHaveBeenCalledWith(
      expect.objectContaining({ filters: [{ description: 'Zed', patterns: ['*.zed'] }] }),
    );
    fixture.destroy();
  });

  it('have no settings, nor their keys, where the program has none', async () => {
    const { commands, fixture } = await setUp();

    expect(commands.commands().map(({ id }) => id)).not.toContain('settings');
    expect(press({ key: ',', ctrlKey: true }).defaultPrevented).toBe(false);
    expect(fixture.nativeElement.querySelector('cx-shortcuts-dialog').textContent).not.toContain(
      'Settings',
    );
  });

  it('are asked for in a palette with Mod+K, also in a field', async () => {
    const { commands } = await setUp();
    const field = document.body.appendChild(document.createElement('input'));

    expect(press({ ctrlKey: true }).defaultPrevented).toBe(true);
    press({ metaKey: true }, field);
    expect(commands.paletteAsked()).toBe(2);
    field.remove();
  });

  it('act behind a modal only when the palette runs them, never behind a question', async () => {
    const { commands } = await setUp();
    const help = () => commands.commands().find(({ id }) => id === 'shortcuts')!;
    const shown = () => document.querySelector('cx-shortcuts-dialog dialog[open]');
    const modal = document.body.appendChild(document.createElement('div'));
    modal.setAttribute('aria-modal', 'true');

    help().run();
    await TestBed.inject(ApplicationRef).whenStable();
    expect(shown()).toBeNull();

    const question = document.body.appendChild(document.createElement('dialog'));
    question.setAttribute('open', '');
    commands.runFromPalette(help());
    await TestBed.inject(ApplicationRef).whenStable();
    expect(shown()).toBeNull();

    question.remove();
    commands.runFromPalette(help());
    await TestBed.inject(ApplicationRef).whenStable();
    expect(shown()).not.toBeNull();
    modal.remove();
  });

  it('are not asked for while a dialog is open', async () => {
    const { commands } = await setUp();
    const dialog = document.body.appendChild(document.createElement('div'));
    dialog.setAttribute('aria-modal', 'true');

    press({ ctrlKey: true });

    expect(commands.paletteAsked()).toBe(0);
    dialog.remove();
  });
});
