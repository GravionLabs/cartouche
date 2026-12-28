import { TestBed } from '@angular/core/testing';
import { classDiagramKind, type ClassDiagram } from '@gravionlabs/cartouche-uml';
import {
  GRID_SIZE_STORAGE_KEY,
  GRID_SNAP_STORAGE_KEY,
  GRID_STORAGE_KEY,
  GridPreference,
} from '../../canvas/grid-preference';
import { classDiagramEditor } from './class-diagram-editor';
import { settle, shellWith } from '../../shell/menu-testing';
import { MemoryStorage, provideMemoryStorage } from '../../testing/memory-storage';

describe('GridMenu', () => {
  let storage: MemoryStorage;

  beforeEach(() => {
    storage = new MemoryStorage();
    TestBed.configureTestingModule({ providers: [provideMemoryStorage(storage)] });
  });

  const setUp = async () => {
    const shell = await shellWith(classDiagramEditor);
    const { store } = await shell.registry.create(classDiagramEditor);
    await settle();
    await settle();
    const text = () => classDiagramKind.serialize(store.model() as ClassDiagram);
    const hidden = () => shell.find('cx-canvas')!.classList.contains('cx-no-grid');
    /** The size of a tile of the pattern, at 100 % the gap between two dots. */
    const gap = () => shell.find('f-background pattern')!.getAttribute('width');
    return { ...shell, store, text, hidden, gap };
  };

  it('shows the grid at the normal size at first', async () => {
    const { find, click, hidden, gap } = await setUp();

    await click('[data-action=grid]');

    expect(find('[data-grid=shown]')!.getAttribute('aria-checked')).toBe('true');
    expect(find('[data-size=normal]')!.getAttribute('aria-checked')).toBe('true');
    expect(hidden()).toBe(false);
    expect(gap()).toBe('20');
  });

  it('hides and shows the grid, stays open and leaves the file alone', async () => {
    const { store, text, find, click, hidden } = await setUp();
    const before = text();
    await click('[data-action=grid]');

    await click('[data-grid=shown]');

    expect(hidden()).toBe(true);
    expect(storage.read(GRID_STORAGE_KEY)).toBe('hidden');
    expect(find('[data-action=grid]')!.getAttribute('aria-label')).toBe('Grid: hidden');
    await click('[data-grid=shown]');
    expect(hidden()).toBe(false);
    expect(text()).toBe(before);
    expect(store.canUndo()).toBe(false);
    expect(store.dirty()).toBe(false);
  });

  it.each([
    ['dense', '10'],
    ['wide', '40'],
  ])('sets the grid to %s and remembers it', async (size, width) => {
    const { store, find, click, gap } = await setUp();
    await click('[data-action=grid]');

    await click(`[data-size=${size}]`);

    expect(gap()).toBe(width);
    expect(find(`[data-size=${size}]`)!.getAttribute('aria-checked')).toBe('true');
    expect(storage.read(GRID_SIZE_STORAGE_KEY)).toBe(size);
    expect(store.canUndo()).toBe(false);
  });

  it('switches snapping, off at first, remembers it and leaves the file alone', async () => {
    const { store, find, click } = await setUp();
    await click('[data-action=grid]');
    const snap = () => find('[data-grid=snap]')!;
    expect(snap().textContent?.trim()).toBe('Snap to grid');
    expect(snap().getAttribute('aria-checked')).toBe('false');

    await click('[data-grid=snap]');

    expect(snap().getAttribute('aria-checked')).toBe('true');
    expect(storage.read(GRID_SNAP_STORAGE_KEY)).toBe('on');
    await click('[data-grid=snap]');
    expect(snap().getAttribute('aria-checked')).toBe('false');
    expect(storage.read(GRID_SNAP_STORAGE_KEY)).toBe('off');
    expect(store.canUndo()).toBe(false);
  });

  it('starts with the snapping that was remembered', () => {
    storage.write(GRID_SNAP_STORAGE_KEY, 'on');

    expect(TestBed.inject(GridPreference).snap()).toBe(true);
  });

  it('closes on a press elsewhere', async () => {
    const { find, click } = await setUp();
    await click('[data-action=grid]');

    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    await settle();

    expect(find('cx-grid-menu [role=menu]')).toBeNull();
  });

  it('starts from what was remembered on this device', () => {
    storage.write(GRID_STORAGE_KEY, 'hidden');
    storage.write(GRID_SIZE_STORAGE_KEY, 'wide');

    const grid = TestBed.inject(GridPreference);

    expect([grid.shown(), grid.size(), grid.gap()]).toEqual([false, 'wide', 40]);
  });

  it('falls back to a shown grid of normal size', () => {
    storage.write(GRID_SIZE_STORAGE_KEY, 'huge');

    const grid = TestBed.inject(GridPreference);

    expect([grid.shown(), grid.size()]).toEqual([true, 'normal']);
  });
});
