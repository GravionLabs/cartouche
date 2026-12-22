import { ChangeDetectionStrategy, Component, signal, viewChild } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { FCanvasComponent, FConnectionComponent, FZoomDirective } from '@foblex/flow';
import { Canvas } from './canvas';
import styles from './canvas.css' with { loader: 'text' };
import { CanvasControls } from './canvas-controls';
import { CanvasConnection, CanvasGroup, CanvasNode } from './canvas-model';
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
  providers: [CanvasControls],
  template: `
    <cx-canvas [nodes]="nodes()" [groups]="groups()" [connections]="connections()">
      <ng-template cxNode [cxNodeOf]="nodes()" let-node>
        <span class="title">{{ node.title }}</span>
      </ng-template>
    </cx-canvas>
  `,
})
class TestHost {
  readonly nodes = signal<readonly Box[]>([]);
  readonly groups = signal<readonly CanvasGroup[]>([]);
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
    expect(all('button')).toHaveLength(0);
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

  it('takes a press anywhere on the handle of a selected line for one on its center', async () => {
    await showTwoBoxes();
    const line: FConnectionComponent = fixture.debugElement.query(
      By.css('f-connection'),
    ).componentInstance;
    const handle = line.fDragHandleEnd();
    const center = handle.point;
    const press = () =>
      handle.hostElement.dispatchEvent(
        new PointerEvent('pointerdown', { bubbles: true, clientX: 500, clientY: 400 }),
      );

    press();
    expect(handle.point).toBe(center);

    line.markAsSelected();
    press();
    expect(handle.point).toEqual({ x: 500, y: 400 });
    document.dispatchEvent(new PointerEvent('pointerup'));
    expect(handle.point).toBe(center);
  });

  it('leaves the browser no area to scroll when a field in it is focused or typed into', () => {
    // jsdom does not scroll, so the rule itself is checked.
    const rule = /cx-canvas,\s*cx-canvas \.f-flow \{\s*overflow: clip;/;
    expect(styles).toMatch(rule);
    expect(styles).not.toMatch(/overflow: (hidden|auto|scroll)/);
  });

  it('zooms in and out', () => {
    const zoom = inside(FZoomDirective);
    const zoomIn = vi.spyOn(zoom, 'zoomIn').mockImplementation(() => {});
    const zoomOut = vi.spyOn(zoom, 'zoomOut').mockImplementation(() => {});

    fixture.componentInstance.canvas().zoomIn();
    fixture.componentInstance.canvas().zoomOut();

    expect(zoomIn).toHaveBeenCalledOnce();
    expect(zoomOut).toHaveBeenCalledOnce();
  });

  it('fits the diagram with room for the toolbar, at most at 100 %', async () => {
    await showTwoBoxes();
    const canvas = inside(FCanvasComponent);
    const fit = vi.spyOn(canvas, 'fitToScreen').mockImplementation(() => {});

    fixture.componentInstance.canvas().fit();

    expect(fit).toHaveBeenCalledWith({ x: 48, y: 160 }, true, true, 1);
  });

  it('fits the diagram below a panel at the top that reaches below half of the canvas', async () => {
    await showTwoBoxes();
    const canvas = fixture.debugElement.query(By.directive(Canvas));
    vi.spyOn(canvas.nativeElement as Element, 'getBoundingClientRect').mockReturnValue(
      DOMRect.fromRect({ width: 1000, height: 600 }),
    );
    const card = document.createElement('div');
    vi.spyOn(card, 'getBoundingClientRect').mockReturnValue(
      DOMRect.fromRect({ width: 300, height: 392 }),
    );
    canvas.injector.get(CanvasControls).coverTop(card);
    const flow = inside(FCanvasComponent);
    const fit = vi.spyOn(flow, 'fitToScreen');

    fixture.componentInstance.canvas().fit(false);

    const top = Math.min(...fixture.componentInstance.nodes().map(({ position }) => position.y));
    expect(flow.transform.position.y + top * flow.getScale()).toBeGreaterThanOrEqual(400);
    expect(fit).not.toHaveBeenCalled();
  });

  describe('reveal', () => {
    const box = (x: number, y: number, width: number, height: number) =>
      DOMRect.fromRect({ x, y, width, height });

    /** A canvas of 1000×600 with a panel over its right 300 px. */
    function underPanel(panel = box(700, 0, 300, 600)): FCanvasComponent {
      const canvas = fixture.debugElement.query(By.directive(Canvas));
      vi.spyOn(canvas.nativeElement as Element, 'getBoundingClientRect').mockReturnValue(
        box(0, 0, 1000, 600),
      );
      const aside = document.createElement('aside');
      vi.spyOn(aside, 'getBoundingClientRect').mockReturnValue(panel);
      canvas.injector.get(CanvasControls).cover(aside);
      return inside(FCanvasComponent);
    }

    it('leaves the view when the element is beside the panel', () => {
      const canvas = underPanel();

      fixture.componentInstance.canvas().reveal({ x: 100, y: 100, width: 160, height: 80 }, false);

      expect(canvas.transform.position).toEqual({ x: 0, y: 0 });
    });

    it('centers an element the panel hides beside the panel', () => {
      const canvas = underPanel();

      fixture.componentInstance.canvas().reveal({ x: 800, y: 100, width: 160, height: 80 }, false);

      expect(canvas.transform.position).toEqual({ x: 350 - 880, y: 300 - 140 });
    });

    it('uses the whole width when the panel leaves too little room', () => {
      const canvas = underPanel(box(100, 0, 900, 600));

      fixture.componentInstance.canvas().reveal({ x: 800, y: 100, width: 160, height: 80 }, false);

      expect(canvas.transform.position).toEqual({ x: 500 - 880, y: 300 - 140 });
    });

    it('shows the top left corner of an element larger than the view', () => {
      const canvas = underPanel();

      fixture.componentInstance
        .canvas()
        .reveal({ x: 800, y: 100, width: 1600, height: 900 }, false);

      expect(canvas.transform.position).toEqual({ x: -800, y: -100 });
    });

    it('brings a group reached with the keyboard into view', async () => {
      const canvas = underPanel();
      fixture.componentInstance.groups.set([
        { id: 'g', position: { x: 800, y: 100 }, size: { width: 160, height: 80 } },
      ]);
      await fixture.whenStable();

      element.querySelector<HTMLElement>('.f-group')!.focus();

      expect(canvas.transform.position).toEqual({ x: -530, y: 160 });
    });

    it('waits two frames for an element that was just added, and does not animate', () => {
      const frames: FrameRequestCallback[] = [];
      vi.stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => frames.push(frame));
      const canvas = underPanel();
      const animate = vi.spyOn(canvas, 'redrawWithAnimation');

      fixture.componentInstance
        .canvas()
        .revealWhenDrawn({ x: 800, y: 100, width: 160, height: 80 });
      frames.shift()!(0);
      expect(canvas.transform.position).toEqual({ x: 0, y: 0 });
      frames.shift()!(0);

      expect(canvas.transform.position).toEqual({ x: -530, y: 160 });
      expect(animate).not.toHaveBeenCalled();
      vi.unstubAllGlobals();
    });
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
