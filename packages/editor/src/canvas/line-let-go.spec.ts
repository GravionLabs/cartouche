// Which releases of a drawn line the canvas reports, and where.
import { ChangeDetectionStrategy, Component, viewChild } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import {
  FCanvasComponent,
  FCreateConnectionEvent,
  FDraggableDirective,
  FReassignConnectionEvent,
} from '@foblex/flow';
import { provideMemoryStorage } from '../testing/memory-storage';
import { Canvas } from './canvas';
import type { CanvasLink, CanvasNode, CanvasOpenLine, CanvasRelink } from './canvas-model';

// jsdom has no ResizeObserver; f-flow uses it to track node sizes.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

@Component({
  imports: [Canvas],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<cx-canvas connectable [nodes]="nodes" [connections]="connections" />`,
})
class TestHost {
  readonly nodes: readonly CanvasNode[] = [
    { id: 'a', position: { x: 0, y: 0 } },
    { id: 'b', position: { x: 300, y: 0 } },
  ];
  readonly connections = [
    {
      id: 'a-b',
      sourceId: 'a',
      targetId: 'b',
      path: [
        { x: 0, y: 0 },
        { x: 300, y: 0 },
      ],
    },
  ];
  readonly canvas = viewChild.required(Canvas);
}

describe('Canvas with a line that is let go', () => {
  let fixture: ComponentFixture<TestHost>;
  let element: HTMLElement;
  let letGo: CanvasOpenLine[];
  let connected: CanvasLink[];
  let relinked: CanvasRelink[];

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [provideMemoryStorage()] });
    fixture = TestBed.createComponent(TestHost);
    element = fixture.nativeElement;
    document.body.append(element);
    await fixture.whenStable();
    [letGo, connected, relinked] = [[], [], []];
    const canvas = fixture.componentInstance.canvas();
    canvas.lineLetGo.subscribe((line) => letGo.push(line));
    canvas.connectRequested.subscribe((link) => connected.push(link));
    canvas.relinked.subscribe((change) => relinked.push(change));
    under(element.querySelector('f-flow'));
  });

  afterEach(() => {
    Reflect.deleteProperty(document, 'elementFromPoint');
    element.remove();
  });

  /** What lies at the point of the release; jsdom has no layout to ask. */
  const under = (hit: Element | null) =>
    Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: () => hit });
  const pointer = (type: string, x: number, y: number, on: EventTarget = document.body) =>
    on.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: x, clientY: y }));
  const pressDot = () => pointer('pointerdown', 10, 10, element.querySelector('.cx-dot')!);
  /** What f-flow says at the end of a line, after the canvas has heard of the release. */
  const report = (targetId?: string, x = 210, y = 120) =>
    fixture.debugElement
      .query(By.directive(FDraggableDirective))
      .injector.get(FDraggableDirective)
      .fCreateConnection.emit(new FCreateConnectionEvent('a~dot', targetId, { x, y }));
  function draw(): void {
    pressDot();
    pointer('pointermove', 210, 120);
    pointer('pointerup', 210, 120);
  }

  it('says from which node and where, in the window and in the zoomed diagram', () => {
    const { transform } = fixture.debugElement.query(By.directive(FCanvasComponent))
      .componentInstance as FCanvasComponent;
    transform.position = { x: 10, y: 20 };
    transform.scale = 2;

    draw();
    report();

    expect(letGo).toEqual([{ sourceId: 'a', at: { x: 100, y: 50 }, point: { x: 210, y: 120 } }]);
    expect(connected).toEqual([]);
  });

  it('says only of the connection when it ends at a node', () => {
    draw();
    report('b');

    expect(connected).toEqual([{ sourceId: 'a', targetId: 'b' }]);
    expect(letGo).toEqual([]);
  });

  it('says nothing after a click on the dot, however f-flow takes it', () => {
    pressDot();
    pointer('pointermove', 13, 10);
    pointer('pointerup', 13, 10);
    report(undefined, 13, 10);

    expect(letGo).toEqual([]);
  });

  it('says nothing of a line given up with Escape', () => {
    pressDot();
    pointer('pointermove', 210, 120);
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    report();

    expect(letGo).toEqual([]);
  });

  it('says nothing of a line that ends without a release', () => {
    pressDot();
    pointer('pointermove', 210, 120);
    report();

    expect(letGo).toEqual([]);
  });

  it.each([
    ['a panel over the canvas', () => document.body.appendChild(document.createElement('aside'))],
    ['the overview', () => element.querySelector('.cx-minimap')],
    ['a node', () => element.querySelector('.f-node')],
    ['nothing, outside the window', () => null],
  ])('says nothing over %s', (_, hit) => {
    const found = hit();
    under(found);
    onTestFinished(() => {
      if (found?.localName === 'aside') found.remove();
    });

    draw();
    report();

    expect(letGo).toEqual([]);
  });

  it('says nothing of an end of a line dropped on nothing', () => {
    draw();
    fixture.debugElement
      .query(By.directive(FDraggableDirective))
      .injector.get(FDraggableDirective)
      .fReassignConnection.emit(
        new FReassignConnectionEvent('a-b', 'target', 'a', 'a', 'b', undefined, { x: 210, y: 120 }),
      );

    expect(letGo).toEqual([]);
    expect(relinked).toEqual([]);
  });
});
