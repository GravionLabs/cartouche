import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ShortcutsDialog } from './shortcuts-dialog';
import { SHORTCUTS } from './shortcuts';

describe('ShortcutsDialog', () => {
  afterEach(() => vi.restoreAllMocks());

  const show = async () => {
    const fixture = TestBed.createComponent(ShortcutsDialog);
    fixture.componentRef.setInput('shortcuts', SHORTCUTS);
    await TestBed.inject(ApplicationRef).whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const dialog = element.querySelector('dialog')!;
    const row = (name: string) =>
      [...element.querySelectorAll('tr')].find(
        (candidate) => candidate.querySelector('td')?.textContent === name,
      )!;
    const caps = (name: string) =>
      [...row(name).querySelectorAll('kbd')].map((cap) => cap.textContent);
    return { component: fixture.componentInstance, element, dialog, caps };
  };

  it('shows the list by group', async () => {
    const { element, caps } = await show();

    expect([...element.querySelectorAll('caption')].map((c) => c.textContent?.trim())).toEqual([
      'File',
      'Documents',
      'Edit',
      'View',
      'Help',
    ]);
    expect(element.querySelectorAll('tr')).toHaveLength(SHORTCUTS.length);
    expect(element.querySelector('.note')?.textContent?.replaceAll(/\s+/g, ' ')).toContain(
      'only Open, Save, Save as and the command palette work there too',
    );
    expect(caps('Save')).toEqual(['Ctrl', 'S']);
    expect(caps('Show the tab with that number')).toEqual(['Alt', '1', 'Alt', '8']);
  });

  it('shows Cmd and Option on macOS', async () => {
    vi.spyOn(navigator, 'platform', 'get').mockReturnValue('MacIntel');
    const { caps } = await show();

    expect(caps('Save')).toEqual(['Cmd', 'S']);
    expect(caps('Close the tab')).toEqual(['Option', 'W']);
  });

  it('opens, and closes with its button and a click beside it', async () => {
    const { component, element, dialog } = await show();
    expect(dialog.open).toBe(false);

    component.open();
    expect(dialog.open).toBe(true);
    element.querySelector<HTMLButtonElement>('[aria-label=Close]')!.click();
    expect(dialog.open).toBe(false);

    component.open();
    element.querySelector('h2')!.click();
    expect(dialog.open).toBe(true);
    dialog.click();
    expect(dialog.open).toBe(false);
  });
});
