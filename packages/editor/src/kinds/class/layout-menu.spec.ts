import { classDiagramKind, type ClassDiagram } from '@gravionlabs/cartouche-uml';
import { Canvas } from '../../canvas/canvas';
import { CanvasControls } from '../../canvas/canvas-controls';
import { classDiagramEditor } from './class-diagram-editor';
import { sequenceEditor } from '../sequence';
import { settle, shellWith } from '../../shell/menu-testing';

const model: ClassDiagram = {
  ...classDiagramKind.create('Orders'),
  packages: [
    { id: 'p', name: 'domain', position: { x: 0, y: 0 }, size: { width: 400, height: 300 } },
  ],
  classes: [
    {
      id: 'a',
      name: 'Order',
      package: 'p',
      position: { x: 20, y: 40 },
      attributes: [],
      methods: [],
    },
    { id: 'b', name: 'Line', attributes: [], methods: [] },
  ],
};

describe('LayoutMenu', () => {
  afterEach(() => vi.restoreAllMocks());

  const setUp = async (start: ClassDiagram = model) => {
    const fit = vi.spyOn(Canvas.prototype, 'fit');
    const shell = await shellWith(classDiagramEditor);
    const { store, injector } = await shell.registry.open(classDiagramEditor, {
      model: start,
      name: 'Orders',
    });
    const canvas = () => injector.get(CanvasControls).canvas();
    // The first fit comes with the first drawing; it is not one of a choice in the menu.
    await vi.waitFor(() => expect(canvas()?.shown()).toBe(true), { timeout: 4000 });
    fit.mockClear();
    const choose = async (selector: string) => {
      await shell.click('[data-action=layout]');
      await shell.click(selector);
      await settle();
    };
    const current = () => store.model() as ClassDiagram;
    const text = () => classDiagramKind.serialize(current());
    /** The fit comes once the new layout is drawn, two frames on. */
    const fitted = () => vi.waitFor(() => expect(fit).toHaveBeenCalled(), { timeout: 4000 });
    return { ...shell, store, current, text, choose, fit, fitted, canvas };
  };
  const checked = (element: HTMLElement) =>
    [...element.querySelectorAll('[role=menuitemradio][aria-checked=true] .name')].map((name) =>
      name.textContent!.trim(),
    );

  it('offers the four directions, the three spacings and to lay out anew', async () => {
    const { element, click } = await setUp();

    await click('[data-action=layout]');

    const names = [...element.querySelectorAll('cx-layout-menu [role^=menuitem] .name')];
    expect(names.map((name) => name.textContent!.trim())).toEqual([
      'Top to bottom',
      'Bottom to top',
      'Left to right',
      'Right to left',
      'Compact',
      'Normal',
      'Spacious',
      'Lay out anew',
    ]);
    expect(checked(element)).toEqual(['Top to bottom', 'Normal']);
  });

  it.each([
    ['[data-direction=bottom-top]', 'direction: bottom-top'],
    ['[data-direction=left-right]', 'direction: left-right'],
    ['[data-direction=right-left]', 'direction: right-left'],
    ['[data-spacing=compact]', 'spacing: compact'],
    ['[data-spacing=spacious]', 'spacing: spacious'],
  ])('stores %s in the file, as one undo step, and fits the view', async (selector, line) => {
    const { store, text, choose, fitted, find } = await setUp();

    await choose(selector);

    expect(text()).toContain(line);
    await fitted();
    expect(find('cx-layout-menu [role=menu]')).toBeNull();
    store.undo();
    expect(store.model()).toBe(model);
    expect(store.canUndo()).toBe(false);
  });

  it('goes back to top to bottom and to normal spacing', async () => {
    const { current, choose, element, click } = await setUp({
      ...model,
      direction: 'left-right',
      spacing: 'compact',
    });

    await choose('[data-direction=top-bottom]');
    await choose('[data-spacing=normal]');

    expect(current().direction).toBe('top-bottom');
    expect(current()).not.toHaveProperty('spacing');
    await click('[data-action=layout]');
    expect(checked(element)).toEqual(['Top to bottom', 'Normal']);
  });

  it('records nothing for what holds already', async () => {
    const { store, choose } = await setUp();

    await choose('[data-direction=top-bottom]');
    await choose('[data-spacing=normal]');

    expect(store.canUndo()).toBe(false);
  });

  it('lays out anew without asking, as one undo step, and fits the view', async () => {
    const { store, current, choose, fitted, find, click } = await setUp();

    await click('[data-action=layout]');
    expect(find('[data-layout=anew]')!.getAttribute('aria-disabled')).toBeNull();
    await click('[data-action=layout]');
    await choose('[data-layout=anew]');

    expect(current().classes.some((c) => c.position)).toBe(false);
    expect(current().packages.some((p) => p.position || p.size)).toBe(false);
    expect(document.querySelector('dialog[open]')).toBeNull();
    await fitted();
    store.undo();
    expect(store.model()).toBe(model);
    expect(store.canUndo()).toBe(false);
  });

  it('says what laying out anew does', async () => {
    const { find, click } = await setUp();
    await click('[data-action=layout]');

    find('[data-layout=anew]')!.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    find('[data-layout=anew]')!.dispatchEvent(new MouseEvent('mouseenter'));
    await new Promise((resolve) => setTimeout(resolve, 700));

    expect(document.body.textContent).toContain('Undo brings them back.');
  });

  it('has nothing to lay out anew without a position', async () => {
    const { store, find, click } = await setUp(classDiagramKind.create('Empty'));

    await click('[data-action=layout]');
    await click('[data-layout=anew]');

    expect(find('[data-layout=anew]')!.getAttribute('aria-disabled')).toBe('true');
    expect(store.canUndo()).toBe(false);
  });

  it('starts at the checked item, moves with the arrows and closes with Escape', async () => {
    const { find, click } = await setUp();
    const key = async (name: string) => {
      document.activeElement!.dispatchEvent(
        new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }),
      );
      await settle();
    };
    const focused = () => document.activeElement!.textContent!.trim();

    await click('[data-action=layout]');
    expect(focused()).toBe('Top to bottom');
    await key('ArrowDown');
    expect(focused()).toBe('Bottom to top');
    await key('ArrowUp');
    await key('ArrowUp');
    expect(focused()).toBe('Lay out anew');
    await key('Home');
    await key('End');
    expect(focused()).toBe('Lay out anew');
    await key('Escape');

    expect(find('cx-layout-menu [role=menu]')).toBeNull();
    expect(document.activeElement).toBe(find('[data-action=layout]'));
  });

  it('is not there for a kind without direction and spacing', async () => {
    const { registry, find } = await shellWith(sequenceEditor);

    await registry.create(sequenceEditor);
    await settle();

    expect(find('cx-layout-menu')).toBeNull();
    expect(find('cx-grid-menu')).not.toBeNull();
  });
});
