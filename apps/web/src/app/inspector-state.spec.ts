import { TestBed } from '@angular/core/testing';
import { INSPECTOR_OPEN_KEY, INSPECTOR_WIDTH_KEY, InspectorState } from './inspector-state';
import { SidebarState } from './sidebar-state';

// The window is shared with the other specs: its width is given back after each test.
const setWidth = (width: number) =>
  Object.defineProperty(window, 'innerWidth', {
    value: width,
    configurable: true,
    writable: true,
  });

describe('InspectorState', () => {
  const before = window.innerWidth;
  beforeEach(() => {
    localStorage.clear();
    setWidth(1280);
    TestBed.resetTestingModule();
  });
  afterEach(() => {
    localStorage.clear();
    setWidth(before);
  });

  const state = () => TestBed.inject(InspectorState);
  const resize = (width: number) => {
    setWidth(width);
    TestBed.inject(SidebarState).measure();
    state().measure();
  };

  it('is docked and open from 800 px on, and not docked below', () => {
    expect(state().docked()).toBe(true);
    expect(state().open()).toBe(true);
    expect(state().width()).toBe(320);

    resize(799);
    expect(state().docked()).toBe(false);
    resize(800);
    expect(state().docked()).toBe(true);
  });

  it('remembers the width and whether it is open', () => {
    state().setWidth(400);
    state().setOpen(false);

    expect(localStorage.getItem(INSPECTOR_WIDTH_KEY)).toBe('400');
    expect(localStorage.getItem(INSPECTOR_OPEN_KEY)).toBe('0');
    TestBed.resetTestingModule();
    expect(state().width()).toBe(400);
    expect(state().open()).toBe(false);
  });

  it('takes no more than the sidebar and the editor leave, and gives the width back', () => {
    state().setWidth(500);

    resize(900);
    // 900 less the frame, the open sidebar of 260 px and 320 px of the editor.
    expect(state().width()).toBe(240);
    TestBed.inject(SidebarState).setOpen(false);
    expect(state().width()).toBe(468);
    resize(1600);
    expect(state().width()).toBe(500);
  });

  it('opens for what is read without remembering it, until the rail is used', () => {
    state().setOpen(false);

    state().reveal();
    expect(state().open()).toBe(true);
    expect(localStorage.getItem(INSPECTOR_OPEN_KEY)).toBe('0');

    state().setOpen(false);
    expect(state().open()).toBe(false);
  });

  it('has a field of the inspector commit before the panel is closed', () => {
    const frame = document.createElement('cx-inspector-frame');
    const field = document.createElement('input');
    frame.append(field);
    document.body.append(frame);
    const blurred = vi.fn<() => void>();
    field.addEventListener('blur', blurred);
    field.focus();

    state().toggle();
    expect(state().open()).toBe(false);
    expect(blurred).toHaveBeenCalledTimes(1);
    field.focus();
    state().toggle();
    expect(state().open()).toBe(true);
    expect(blurred).toHaveBeenCalledTimes(1);
    frame.remove();
  });

  it('has a field of the inspector commit before it moves between panel and canvas', () => {
    state();
    const frame = document.createElement('cx-inspector-frame');
    const field = document.createElement('input');
    frame.append(field);
    document.body.append(frame);
    const blurred = vi.fn<() => void>();
    field.addEventListener('blur', blurred);
    field.focus();

    resize(1000);
    expect(blurred).not.toHaveBeenCalled();
    resize(700);
    expect(blurred).toHaveBeenCalledTimes(1);
    frame.remove();
  });
});
