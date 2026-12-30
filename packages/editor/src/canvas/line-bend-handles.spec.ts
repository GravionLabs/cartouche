import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { DocumentStore } from '../documents/document-store';
import { Selection } from '../documents/view-state';
import { provideMemoryStorage } from '../testing/memory-storage';
import type { CanvasBends, CanvasConnection } from './canvas-model';
import { GridPreference } from './grid-preference';
import { type HandleCanvas, LineBendHandles } from './line-bend-handles';
import { ViewMode } from './view-mode';

const PATH = [
  { x: 0, y: 0 },
  { x: 0, y: 200 },
  { x: 100, y: 200 },
];
const LINE: CanvasConnection = {
  id: 'bent',
  sourceId: 'a',
  targetId: 'b',
  path: PATH,
  bends: [{ x: 0, y: 200 }],
};

@Component({
  imports: [LineBendHandles],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<cx-line-bend-handles
    [lines]="lines()"
    [canvas]="canvas"
    [off]="off()"
    (dragged)="dragged.push($event)"
    (changed)="changed.push($event)"
  />`,
})
class TestHost {
  readonly lines = signal<readonly CanvasConnection[]>([
    LINE,
    { ...LINE, id: 'fixed', bends: undefined },
  ]);
  readonly off = signal(false);
  readonly dragging = signal(false);
  readonly canvas: HandleCanvas = {
    scale: signal(0.5),
    dragging: this.dragging,
    doubleClicked: () => true,
    reveal: () => {},
  };
  readonly dragged: (CanvasBends | undefined)[] = [];
  readonly changed: CanvasBends[] = [];
}

describe('LineBendHandles', () => {
  let fixture: ComponentFixture<TestHost>;
  let host: TestHost;
  let element: HTMLElement;
  let selection: Selection;
  const locked = signal(false);
  const model = signal<unknown>('first');

  beforeEach(async () => {
    locked.set(false);
    model.set('first');
    TestBed.configureTestingModule({
      providers: [
        provideMemoryStorage(),
        Selection,
        { provide: DocumentStore, useValue: { model, locked } },
      ],
    });
    fixture = TestBed.createComponent(TestHost);
    host = fixture.componentInstance;
    element = fixture.nativeElement;
    document.body.append(element);
    selection = TestBed.inject(Selection);
    selection.set(['bent']);
    await fixture.whenStable();
  });

  afterEach(() => {
    fixture.destroy();
    element.remove();
  });

  const names = () =>
    [...element.querySelectorAll('button')].map((button) => button.getAttribute('aria-label'));
  const handle = (key: string) =>
    element.querySelector<HTMLButtonElement>(`[data-handle="${key}"]`)!;
  const pointer = (
    type: string,
    x: number,
    y: number,
    more: PointerEventInit = {},
    on: EventTarget = document.body,
  ) =>
    on.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        isPrimary: true,
        pointerId: 1,
        buttons: type === 'pointerup' ? 0 : 1,
        clientX: x,
        clientY: y,
        ...more,
      }),
    );
  const press = (key: string, more: PointerEventInit = {}) =>
    pointer('pointerdown', 300, 300, more, handle(key));
  const moved = (x: number, y: number) => ({ id: 'bent', bends: [{ x, y }] });

  it('has a named handle of 24 px on the bend and in the middle of each piece', () => {
    expect(names()).toEqual([
      'Add a bend in piece 1 of 2',
      'Bend 1 of 1',
      'Add a bend in piece 2 of 2',
    ]);
    const { width, height, transform } = handle('bend-0').style;
    // The zoom of 50 % is taken back.
    expect([width, height]).toEqual(['24px', '24px']);
    expect(transform).toContain('scale(2)');
  });

  it.each<[string, () => void]>([
    ['no line selected', () => selection.clear()],
    ['two elements selected', () => selection.set(['bent', 'a'])],
    ['a line without bends of its own', () => selection.set(['fixed'])],
    ['a locked document', () => locked.set(true)],
    ['a read-only document', () => TestBed.inject(ViewMode).setReadOnly()],
    ['view mode', () => TestBed.inject(ViewMode).toggle()],
    ['a text being typed', () => host.off.set(true)],
    ['something else being dragged', () => host.dragging.set(true)],
  ])('has none with %s', async (_, change) => {
    change();
    await fixture.whenStable();

    expect(names()).toEqual([]);
  });

  it('says the bends during a drag, and what they become once at its end', () => {
    press('bend-0');
    pointer('pointermove', 310, 300);
    pointer('pointermove', 320, 330);
    expect(host.dragged).toEqual([moved(20, 200), moved(40, 260)]);
    expect(host.changed).toEqual([]);

    pointer('pointerup', 320, 330);
    pointer('pointermove', 400, 400);

    expect(host.dragged.slice(2)).toEqual([undefined]);
    expect(host.changed).toEqual([moved(40, 260)]);
  });

  it('changes nothing by a click, a small movement or another button', () => {
    press('middle-0');
    pointer('pointermove', 302, 302);
    pointer('pointerup', 302, 302);
    handle('middle-0').dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    press('bend-0', { button: 2 });
    pointer('pointermove', 400, 400);
    pointer('pointerup', 400, 400);

    expect(host.dragged).toEqual([]);
    expect(host.changed).toEqual([]);
  });

  const escape = () =>
    document.body.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    );
  it.each<[string, () => void]>([
    ['Escape', () => void escape()],
    ['a pointer taken away', () => void pointer('pointercancel', 340, 340)],
    ['a release nobody saw', () => void pointer('pointermove', 350, 350, { buttons: 0 })],
    ['the window losing the focus', () => void window.dispatchEvent(new Event('blur'))],
    ['a document changed meanwhile', () => model.set('second')],
    ['another selection', () => selection.clear()],
  ])('changes nothing after %s', (_, end) => {
    press('bend-0');
    pointer('pointermove', 340, 340);
    end();
    pointer('pointermove', 360, 360);
    pointer('pointerup', 360, 360);

    expect(host.dragged).toEqual([moved(80, 280), undefined]);
    expect(host.changed).toEqual([]);
  });

  it('keeps wheel, keys and other pointers off the canvas until it is let go', () => {
    const heard: string[] = [];
    const over = new AbortController();
    const types = ['wheel', 'keydown', 'pointerdown', 'mousedown', 'touchstart'];
    for (const type of types) {
      document.addEventListener(type, () => heard.push(type), {
        capture: true,
        signal: over.signal,
      });
    }
    const all = () => {
      for (const type of types) {
        document.body.dispatchEvent(new Event(type, { bubbles: true, cancelable: true }));
      }
    };
    press('bend-0');
    heard.length = 0;

    all();
    pointer('pointermove', 340, 340, { pointerId: 2 });
    expect(heard).toEqual([]);
    expect(host.dragged).toEqual([]);

    pointer('pointerup', 300, 300);
    all();
    over.abort();
    expect(heard).toEqual(types);
  });

  it('goes to the grid with snapping on, but not with Alt', () => {
    TestBed.inject(GridPreference).setSnap(true);

    press('bend-0');
    pointer('pointermove', 317, 300);
    pointer('pointerup', 317, 300);
    press('bend-0');
    pointer('pointermove', 317, 300);
    pointer('pointerup', 317, 300, { altKey: true });

    expect(host.changed).toEqual([moved(30, 210), moved(34, 200)]);
  });

  it('removes a bend by a double click only when both presses were on it', () => {
    const click = (key: string) => {
      press(key);
      pointer('pointerup', 300, 300);
    };
    const twice = () =>
      handle('bend-0').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));

    click('bend-0');
    twice();
    click('middle-0');
    click('bend-0');
    twice();
    expect(host.changed).toEqual([]);

    click('bend-0');
    twice();
    expect(host.changed).toEqual([{ id: 'bent', bends: [] }]);
  });
});
