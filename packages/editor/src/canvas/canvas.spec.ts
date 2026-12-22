import { ChangeDetectionStrategy, Component, signal, viewChild } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { FCanvasComponent, FZoomDirective } from '@foblex/flow';
import { Canvas } from './canvas';
import { CanvasConnection, CanvasNode } from './canvas-model';
import { CanvasNodeTemplate } from './canvas-node-template';

// jsdom has no ResizeObserver; f-flow uses it to track node sizes.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

interface Box extends CanvasNode {
  readonly title: string;
}

@Component({
  imports: [Canvas, CanvasNodeTemplate],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <cx-canvas [nodes]="nodes()" [connections]="connections()">
      <ng-template cxNode [cxNodeOf]="nodes()" let-node>
        <span class="title">{{ node.title }}</span>
      </ng-template>
    </cx-canvas>
  `,
})
class TestHost {
  readonly nodes = signal<readonly Box[]>([]);
  readonly connections = signal<readonly CanvasConnection[]>([]);
  readonly canvas = viewChild.required(Canvas);
}

describe('Canvas', () => {
  let fixture: ComponentFixture<TestHost>;
  let element: HTMLElement;

  beforeEach(async () => {
    fixture = TestBed.createComponent(TestHost);
    element = fixture.nativeElement;
    await fixture.whenStable();
  });

  const all = (selector: string) => element.querySelectorAll(selector);
  const inside = <T>(token: new (...args: never[]) => T): T =>
    fixture.debugElement.query(By.directive(token)).injector.get(token);
  const button = (name: string) =>
    [...element.querySelectorAll('button')].find(
      (b) => (b.getAttribute('aria-label') ?? b.textContent?.trim()) === name,
    ) as HTMLButtonElement;

  async function showTwoBoxes(): Promise<void> {
    fixture.componentInstance.nodes.set([
      { id: 'a', title: 'Order', position: { x: 0, y: 0 } },
      { id: 'b', title: 'Item', position: { x: 300, y: 0 } },
    ]);
    fixture.componentInstance.connections.set([{ id: 'a-b', sourceId: 'a', targetId: 'b' }]);
    await fixture.whenStable();
  }

  it('is an empty grid that can be dragged and zoomed', () => {
    expect(all('f-flow')).toHaveLength(1);
    expect(all('f-background pattern')).toHaveLength(1);
    expect(all('[fNode], .f-node')).toHaveLength(0);
    expect(all('f-connection')).toHaveLength(0);
    expect(inside(FZoomDirective).isEnabled()).toBe(true);
  });

  it('draws the nodes through the template, and the connections', async () => {
    await showTwoBoxes();

    expect([...all('.f-node .title')].map((e) => e.textContent)).toEqual(['Order', 'Item']);
    expect(all('f-connection')).toHaveLength(1);
  });

  it('zooms in and out with its buttons', () => {
    const zoom = inside(FZoomDirective);
    const zoomIn = vi.spyOn(zoom, 'zoomIn').mockImplementation(() => {});
    const zoomOut = vi.spyOn(zoom, 'zoomOut').mockImplementation(() => {});

    button('Zoom in').click();
    button('Zoom out').click();

    expect(zoomIn).toHaveBeenCalledOnce();
    expect(zoomOut).toHaveBeenCalledOnce();
  });

  it('fits the diagram, at most at 100 %', async () => {
    await showTwoBoxes();
    const canvas = inside(FCanvasComponent);
    const fit = vi.spyOn(canvas, 'fitToScreen').mockImplementation(() => {});

    button('Fit').click();

    expect(fit).toHaveBeenCalledWith({ x: 40, y: 40 }, true, true, 1);
  });

  it('goes back to the start view when there is nothing to fit', () => {
    const canvas = inside(FCanvasComponent);
    const fit = vi.spyOn(canvas, 'fitToScreen');
    canvas.setScale(1.5);
    canvas.transform.position = { x: 120, y: 80 };

    fixture.componentInstance.canvas().fit(false);

    expect(canvas.getScale()).toBe(1);
    expect(canvas.getPosition()).toEqual({ x: 0, y: 0 });
    expect(canvas.hostElement.style.transform).toBe('matrix(1, 0, 0, 1, 0, 0)');
    expect(fit).not.toHaveBeenCalled();
  });
});
