import guide from '../../../../docs/guide/shortcuts.md' with { loader: 'text' };
import {
  ANNOTATION_SHORTCUTS,
  ariaKeys,
  keyCaps,
  keyText,
  kindShortcuts,
  SHORTCUTS,
  SHORTCUT_GROUPS,
  shortcutById,
  shortcutOf,
} from './shortcuts';
import { ACTIVITY_SHORTCUTS } from '../kinds/activity/activity-shortcuts';
import { C4_SHORTCUTS } from '../kinds/c4/c4-shortcuts';
import { DFD_SHORTCUTS } from '../kinds/dfd/dfd-shortcuts';
import { COMPONENT_SHORTCUTS } from '../kinds/component/component-shortcuts';
import { DEPLOYMENT_SHORTCUTS } from '../kinds/deployment/deployment-shortcuts';
import { USE_CASE_SHORTCUTS } from '../kinds/use-case/use-case-shortcuts';
import { CLASS_SHORTCUTS } from '../kinds/class/class-shortcuts';
import { ER_SHORTCUTS } from '../kinds/er/er-shortcuts';
import { FLOWCHART_SHORTCUTS } from '../kinds/flowchart/flowchart-shortcuts';
import { MINDMAP_SHORTCUTS } from '../kinds/mindmap/mindmap-shortcuts';
import { STATE_SHORTCUTS } from '../kinds/state/state-shortcuts';
import { SEQUENCE_SHORTCUTS, WALKTHROUGH_SHORTCUTS } from '../kinds/sequence/sequence-shortcuts';

const press = (key: string, init: KeyboardEventInit = {}, target?: HTMLElement) => {
  const event = new KeyboardEvent('keydown', { key, cancelable: true, ...init });
  if (target) Object.defineProperty(event, 'target', { value: target });
  return event;
};
const found = (event: KeyboardEvent) => shortcutOf(event, SHORTCUTS)?.id ?? null;

describe('the list of shortcuts', () => {
  it('gives every shortcut its own id, a name, a group and keys', () => {
    expect(new Set(SHORTCUTS.map(({ id }) => id)).size).toBe(SHORTCUTS.length);
    const all = [...SHORTCUTS, ...CLASS_SHORTCUTS, ...SEQUENCE_SHORTCUTS];
    expect(new Set(all.map(({ id }) => id)).size).toBe(all.length);
    for (const { name, group, keys } of all) {
      expect(name).not.toBe('');
      expect(SHORTCUT_GROUPS).toContain(group);
      expect(keys.length).toBeGreaterThan(0);
    }
  });

  it('holds the shortcuts of the documents, of editing and of the view', () => {
    const keys = (group: string) =>
      SHORTCUTS.filter((shortcut) => shortcut.group === group).map((s) => keyText(s, false));

    expect(keys('Documents')).toEqual([
      'Alt+1 to Alt+8',
      'Alt+9',
      'Alt+PageUp',
      'Alt+PageDown',
      'Alt+W',
    ]);
    expect(keys('Edit')).toEqual([
      'Ctrl+Z',
      'Ctrl+Shift+Z, Ctrl+Y',
      'Delete, Backspace',
      'F2',
      'Shift+F10, ContextMenu',
      '↑, ↓, ←, →',
      'Ctrl+A',
      'Esc',
    ]);
    expect(keys('View')).toEqual(['Ctrl+F', 'V', '+', '-', '0', 'Z', 'F', 'Ctrl+,']);
  });

  it('leaves what only class diagrams have to their own list', () => {
    expect(CLASS_SHORTCUTS.map((shortcut) => keyText(shortcut, false))).toEqual([
      'N',
      'A',
      'M',
      'Enter',
      // The handles on the bends of a relation.
      'Enter',
      '↑, ↓, ←, →',
      'Delete, Backspace',
      'C',
      'Ctrl+↑, Ctrl+↓, Ctrl+←, Ctrl+→',
      'Alt+↑, Alt+↓, Alt+←, Alt+→',
      'Ctrl+C',
      'Ctrl+X',
      'Ctrl+V',
      'Ctrl+D',
    ]);
  });

  it('keeps the keys of the walkthrough with the sequence diagrams', () => {
    expect(WALKTHROUGH_SHORTCUTS.map((shortcut) => keyText(shortcut, false))).toEqual([
      '←',
      '→',
      '↑, Home',
      '↓, End',
      'Esc',
    ]);
  });

  it('works without a document only for opening and the list itself', () => {
    expect(SHORTCUTS.filter((s) => s.withoutDocument).map(({ id }) => id)).toEqual([
      'open',
      'settings',
      'palette',
      'shortcuts',
    ]);
  });

  it('finds the shortcut of an event', () => {
    expect(found(press('z', { ctrlKey: true }))).toBe('undo');
    expect(found(press('Z', { metaKey: true, shiftKey: true }))).toBe('redo');
    expect(found(press('y', { ctrlKey: true }))).toBe('redo');
    expect(found(press('+', { shiftKey: true }))).toBe('zoom-in');
    expect(found(press('=', {}))).toBe('zoom-in');
    expect(found(press('?', { shiftKey: true }))).toBe('shortcuts');
    expect(found(press('0', { ctrlKey: true }))).toBeNull();
    expect(found(press('f', { ctrlKey: true }))).toBe('find');
    expect(found(press('f', { metaKey: true }))).toBe('find');
    expect(found(press('z'))).toBe('zoom-selection');
    expect(found(press(',', { ctrlKey: true }))).toBe('settings');
    expect(found(press(',', { metaKey: true }))).toBe('settings');
    expect(found(press(','))).toBeNull();
    expect(found(press('k', { ctrlKey: true }))).toBe('palette');
    expect(found(press('k', { metaKey: true }))).toBe('palette');
  });

  it('takes Alt shortcuts by the place of the key, as Option changes the character', () => {
    expect(found(press('∑', { altKey: true, code: 'KeyW' }))).toBe('tab-close');
    expect(found(press('¡', { altKey: true, code: 'Digit1' }))).toBe('tab-number');
    // AltGr on Windows.
    expect(found(press('@', { altKey: true, ctrlKey: true, code: 'KeyW' }))).toBeNull();
  });

  it('takes Alt with a letter by the letter on the key, as on AZERTY and Dvorak', () => {
    expect(found(press('w', { altKey: true, code: 'KeyZ' }))).toBe('tab-close');
    expect(found(press('z', { altKey: true, code: 'KeyW' }))).toBeNull();
  });

  it('leaves a field its own keys, except those of the files and the palette', () => {
    const input = document.createElement('input');
    const editable = document.createElement('div');
    editable.setAttribute('contenteditable', 'true');
    for (const target of [input, editable, document.createElement('textarea')]) {
      for (const { id, group, keys } of SHORTCUTS) {
        for (const one of keys) {
          const parts = one === '+' ? [one] : one.split('+');
          const key = parts.pop()!;
          const event = press(
            key,
            {
              ctrlKey: parts.includes('Mod'),
              shiftKey: parts.includes('Shift'),
              altKey: parts.includes('Alt'),
              code: /^\d$/.test(key) ? `Digit${key}` : key === 'W' ? 'KeyW' : key,
            },
            target,
          );
          expect(found(event)).toBe(group === 'File' || id === 'palette' ? id : null);
        }
      }
    }
  });

  it('names Cmd and Option on macOS', () => {
    expect(keyCaps('Mod+Shift+S', true)).toEqual(['Cmd', 'Shift', 'S']);
    expect(keyCaps('Alt+W', true)).toEqual(['Option', 'W']);
    expect(keyCaps('Alt+W', false)).toEqual(['Alt', 'W']);
    expect(ariaKeys(shortcutById('redo')!, false)).toBe('Control+Shift+Z Control+Y');
    expect(ariaKeys(shortcutById('zoom-in')!, false)).toBe('Plus');
  });

  it('takes what a kind adds, and keeps the keys of its own ids', () => {
    const command = (id: string, shortcut?: string) => ({
      id,
      shortcut,
      label: id,
      icon: '',
      group: 'edit' as const,
      run: () => {},
    });

    expect(
      kindShortcuts([command('add', 'Mod+D'), command('delete', 'X'), command('other')]),
    ).toEqual([
      { id: 'add', name: 'add', group: 'Edit', keys: ['Mod+D'], where: 'outside-fields' },
    ]);
  });

  it('is what the guide says', () => {
    const rows: string[][] = [];
    let group = '';
    for (const line of guide.split('\n')) {
      if (line.startsWith('## ')) group = line.slice(3);
      if (!line.startsWith('| ') || line.startsWith('| Keys') || line.startsWith('| :')) continue;
      const cells = line
        .slice(2, -2)
        .split(' | ')
        .map((cell) => cell.trim().replaceAll('`', ''));
      rows.push([group, ...cells]);
    }

    const lists = [
      ['All', SHORTCUTS],
      ['With notes and frames', Object.values(ANNOTATION_SHORTCUTS)],
      ['Class', CLASS_SHORTCUTS],
      ['Entity-relationship', ER_SHORTCUTS],
      ['Sequence', SEQUENCE_SHORTCUTS],
      ['State', STATE_SHORTCUTS],
      ['Activity', ACTIVITY_SHORTCUTS],
      ['Component', COMPONENT_SHORTCUTS],
      ['Deployment', DEPLOYMENT_SHORTCUTS],
      ['Use case', USE_CASE_SHORTCUTS],
      ['C4', C4_SHORTCUTS],
      ['Data flow', DFD_SHORTCUTS],
      ['Mind map', MINDMAP_SHORTCUTS],
      ['Flowchart', FLOWCHART_SHORTCUTS],
    ] as const;
    expect(rows).toEqual(
      SHORTCUT_GROUPS.flatMap((title) =>
        lists.flatMap(([diagram, list]) =>
          list
            .filter(({ group }) => group === title)
            .map((shortcut) => [
              title,
              keyText(shortcut, false),
              shortcut.name,
              shortcut.where === 'everywhere' ? 'Everywhere' : 'Outside fields',
              diagram,
            ]),
        ),
      ),
    );
  });
});
