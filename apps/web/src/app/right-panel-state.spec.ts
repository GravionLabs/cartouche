import { TestBed } from '@angular/core/testing';
import { INSPECTOR_OPEN_KEY, INSPECTOR_WIDTH_KEY, RightPanelState } from './right-panel-state';
import { SidebarState } from './sidebar-state';

const SOURCE_OPEN_KEY = 'cartouche.source-open';
const SOURCE_WIDTH_KEY = 'cartouche.source-width';

// The window is shared with the other specs: its width is given back after each test.
const setWidth = (width: number) =>
  Object.defineProperty(window, 'innerWidth', {
    value: width,
    configurable: true,
    writable: true,
  });

describe('RightPanelState', () => {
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

  const state = () => TestBed.inject(RightPanelState);
  const resize = (width: number) => {
    setWidth(width);
    TestBed.inject(SidebarState).measure();
    state().measure();
  };
  const reload = () => {
    TestBed.resetTestingModule();
    return state();
  };

  it('is docked from 800 px on and starts with the inspector', () => {
    expect(state().docked()).toBe(true);
    expect(state().shown()).toBe('inspector');
    expect(state().width()).toBe(320);

    resize(799);
    expect(state().docked()).toBe(false);
    resize(800);
    expect(state().docked()).toBe(true);
  });

  it('opens the closed one, switches to the other one and closes the open one', () => {
    state().toggle('inspector');
    expect(state().shown()).toBeNull();
    expect(state().open()).toBe(false);
    state().toggle('source');
    expect(state().shown()).toBe('source');
    state().toggle('inspector');
    expect(state().shown()).toBe('inspector');
    state().toggle('source');
    state().toggle('source');
    expect(state().shown()).toBeNull();
  });

  it.each(['inspector', 'source', null] as const)('shows %s again after a reload', (panel) => {
    state().show(panel);

    expect(reload().shown()).toBe(panel);
  });

  it('has one width whichever of the two it shows, and keeps the source width of the window', () => {
    state().setWidth(400);
    state().show('source');
    expect(state().width()).toBe(400);
    state().setWidth(500);

    expect(localStorage.getItem(INSPECTOR_WIDTH_KEY)).toBe('500');
    expect(localStorage.getItem(SOURCE_WIDTH_KEY)).toBeNull();
    expect(reload().width()).toBe(500);
    state().show('inspector');
    expect(state().width()).toBe(500);
  });

  it('keeps the width of the source beside the canvas when the panel is resized', () => {
    localStorage.setItem(SOURCE_WIDTH_KEY, '470');
    state().setWidth(600);

    expect(localStorage.getItem(SOURCE_WIDTH_KEY)).toBe('470');
  });

  it.each([
    [{ [INSPECTOR_OPEN_KEY]: '1', [SOURCE_OPEN_KEY]: '0' }, 'inspector'],
    [{ [INSPECTOR_OPEN_KEY]: '0', [SOURCE_OPEN_KEY]: '1' }, 'source'],
    [{ [INSPECTOR_OPEN_KEY]: '1', [SOURCE_OPEN_KEY]: '1' }, 'source'],
    [{ [INSPECTOR_OPEN_KEY]: '0' }, null],
  ])('takes over %o of v0.4.0', (stored, panel) => {
    for (const [key, value] of Object.entries(stored)) localStorage.setItem(key, value);

    expect(state().shown()).toBe(panel);
  });

  it('takes over the stored inspector width, else the stored source width, within the limits', () => {
    localStorage.setItem(INSPECTOR_WIDTH_KEY, '380');
    localStorage.setItem(SOURCE_WIDTH_KEY, '470');
    expect(state().width()).toBe(380);
    state().show('source');
    expect(state().width()).toBe(380);

    localStorage.removeItem(INSPECTOR_WIDTH_KEY);
    expect(reload().width()).toBe(470);
    localStorage.setItem(INSPECTOR_WIDTH_KEY, '100');
    expect(reload().width()).toBe(280);
  });

  it('takes no more than the sidebar and the editor leave, and gives the width back', () => {
    state().setWidth(500);

    resize(900);
    // 900 less the frame, the open sidebar of 260 px and 320 px of the editor leave less than 280 px.
    expect(state().width()).toBe(280);
    TestBed.inject(SidebarState).setOpen(false);
    expect(state().width()).toBe(468);
    resize(1600);
    expect(state().width()).toBe(500);
  });

  it('has no limit of 640 px and never goes narrower than 280 px', () => {
    resize(1600);
    state().setWidth(900);
    expect(state().width()).toBe(900);
    state().setWidth(100);
    expect(state().width()).toBe(280);

    resize(800);
    expect(state().width()).toBe(280);
  });

  it.each(['source', null] as const)(
    'switches from %s to the inspector for what is read, without remembering it',
    (panel) => {
      state().show(panel);

      state().reveal();
      expect(state().shown()).toBe('inspector');
      expect(reload().shown()).toBe(panel);
    },
  );

  it('forgets what was revealed once the rail is used', () => {
    state().show('source');
    state().reveal();

    state().toggle('source');
    expect(state().shown()).toBe('source');
    state().reveal();
    state().toggle('inspector');
    expect(state().shown()).toBeNull();
  });

  it('holds the source from the first time it is shown until the panel closes', () => {
    expect(state().holdsSource()).toBe(false);
    state().show('source');
    expect(state().holdsSource()).toBe(true);
    state().show('inspector');
    expect(state().holdsSource()).toBe(true);
    state().show(null);
    expect(state().holdsSource()).toBe(false);
    state().show('inspector');
    expect(state().holdsSource()).toBe(false);
  });

  it('toggles only the source in a narrow window', () => {
    resize(700);

    state().toggle('source');
    expect(localStorage.getItem(SOURCE_OPEN_KEY)).toBe('1');
    state().toggle('inspector');
    state().toggle('source');
    expect(localStorage.getItem(SOURCE_OPEN_KEY)).toBe('0');
    expect(localStorage.getItem(INSPECTOR_OPEN_KEY)).toBeNull();
  });

  it.each(['source', null] as const)(
    'has a field of the inspector commit before the panel shows %s',
    (panel) => {
      const frame = document.createElement('cx-inspector-frame');
      const field = document.createElement('input');
      frame.append(field);
      document.body.append(frame);
      const blurred = vi.fn<() => void>();
      field.addEventListener('blur', blurred);
      field.focus();

      state().show(panel);

      expect(blurred).toHaveBeenCalledTimes(1);
      frame.remove();
    },
  );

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
