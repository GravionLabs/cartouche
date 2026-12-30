import { type Rect, unionRects } from '@gravionlabs/cartouche-format';
import type { Viewport } from '../documents/view-state';
import type { CanvasControls } from './canvas-controls';
import type { CanvasPoint } from './canvas-model';
import { fitAround, fitPadding, inTheWay } from './fit-padding';
import { freeArea, nearestFree, shrinkToFree } from './free-area';

interface Size {
  readonly width: number;
  readonly height: number;
}

/** What {@link CanvasView} gets from the canvas, which alone talks to f-flow. */
export interface ViewSurface {
  /** The canvas, in the coordinates of the window. */
  area(): DOMRect;
  /** The panels over the canvas, in the coordinates of the window; none without controls. */
  panels(): Pick<CanvasControls, 'covered' | 'keptClear' | 'coveredBySelection'> | null;
  /** Where the origin of the diagram is on the canvas, and the zoom. */
  transform(): Viewport;
  /** Changes the zoom, which is drawn by the next move. */
  zoom(scale: number): void;
  moveTo(position: CanvasPoint, animated: boolean): void;
  /** `fitToScreen` of f-flow, at most at 100 %. */
  fitToScreen(padding: CanvasPoint, animated: boolean): void;
  /** 100 %, which is drawn by the next move. */
  resetZoom(): void;
  /** Where the nodes and groups are in the diagram. */
  corners(): readonly CanvasPoint[];
  /** The bounds of the nodes and groups at 100 %. */
  diagramSize(): Size;
  /** Whether there is a document, whose elements `places` gives. */
  hasDocument(): boolean;
  model(): unknown;
  places(): ReadonlyMap<string, Rect>;
  /** The ids of the selected elements. */
  selected(): readonly string[];
  /** Whether the element with this id is still the one to show, after a wait. */
  stillWanted(id: string): boolean;
  reveal(rect: Rect, animated: boolean, shrink: boolean, minScale: number): void;
}

/** Decides where the view of the canvas goes to show a part of the diagram. */
export class CanvasView {
  /** The model f-flow has had the time to draw and measure. */
  private drawn: unknown;

  constructor(private readonly surface: ViewSurface) {
    this.drawn = surface.model();
  }

  /** Takes note of a model that the canvas is about to draw. */
  follow(model: unknown): void {
    if (model !== this.drawn) whenDrawn(() => (this.drawn = model));
  }

  fit(animated: boolean): void {
    const move = animated && !prefersReducedMotion();
    if (this.surface.corners().length === 0) {
      // The reset of f-flow does nothing without nodes.
      this.surface.resetZoom();
      this.surface.moveTo({ x: 0, y: 0 }, move);
      return;
    }
    const area = this.surface.area();
    const size = this.surface.diagramSize();
    const panels = panelsAt(area, this.keptClear());
    if (!inTheWay(area, panels)) {
      this.surface.fitToScreen(fitPadding(area, size), move);
      return;
    }
    const { scale, position } = fitAround(area, { ...this.diagramOrigin(), ...size }, panels);
    this.surface.zoom(scale);
    this.surface.moveTo(position, move);
  }

  fitSelection(animated: boolean): void {
    const ids = this.surface.selected();
    if (!this.surface.hasDocument() || ids.length === 0) return;
    const elements = this.surface.places();
    const rects = ids.flatMap((id) => elements.get(id) ?? []);
    const area = this.surface.area();
    if (rects.length === 0 || area.width === 0 || area.height === 0) return;
    const panels = panelsAt(area, this.covered());
    const { scale, position } = fitAround(area, unionRects(rects), panels);
    this.surface.zoom(scale);
    this.surface.moveTo(position, animated && !prefersReducedMotion());
  }

  shrinks(panel: Element): boolean {
    if (this.surface.corners().length === 0) return false;
    const area = this.surface.area();
    const diagram = { ...this.diagramOrigin(), ...this.surface.diagramSize() };
    const scale = (except?: Element) =>
      fitAround(area, diagram, panelsAt(area, this.keptClear(except))).scale;
    return scale() < scale(panel) - 1e-6;
  }

  isHidden(rect: Rect): boolean {
    const view = this.surface.area();
    if (view.width === 0 || view.height === 0) return false;
    const [from, to] = this.cornersInView(rect);
    return (
      from.x < 0 ||
      from.y < 0 ||
      to.x > view.width ||
      to.y > view.height ||
      panelsAt(view, this.covered()).some((p) => overlaps(p, from, to))
    );
  }

  placeClear(size: Size, at: CanvasPoint, taken: readonly Rect[]): CanvasPoint {
    const view = this.surface.area();
    const panels = panelsAt(view, this.covered());
    return nearestFree(view, [...panels, ...taken], size, at);
  }

  revealElement(id: string, minScale: number): void {
    const animated = this.surface.model() === this.drawn;
    whenDrawn(() => {
      if (!this.surface.stillWanted(id)) return;
      const rect = this.surface.places().get(id);
      if (rect) this.surface.reveal(rect, animated, false, minScale);
    });
  }

  reveal(rect: Rect, animated: boolean, shrink: boolean, minScale: number): void {
    const view = this.surface.area();
    // Not laid out: there is nothing to judge by.
    if (view.width === 0 || view.height === 0) return;
    const covered = this.covered();
    const { position, scale: zoomed } = this.surface.transform();
    let scale = zoomed;
    const panels = panelsAt(view, covered);
    const factor = shrink
      ? shrinkToFree(view, panels, { width: rect.width * scale, height: rect.height * scale })
      : Math.max(1, minScale / scale);
    if (factor !== 1) {
      scale *= factor;
      this.surface.zoom(scale);
    }
    const width = rect.width * scale;
    const height = rect.height * scale;
    const left = position.x + rect.x * scale;
    const top = position.y + rect.y * scale;
    const hidden = covered.some(
      (panel) =>
        view.left + left < panel.right &&
        view.left + left + width > panel.left &&
        view.top + top < panel.bottom &&
        view.top + top + height > panel.top,
    );
    // A new zoom is drawn only by moving.
    if (
      factor === 1 &&
      !hidden &&
      left >= 0 &&
      top >= 0 &&
      left + width <= view.width &&
      top + height <= view.height
    ) {
      return;
    }
    const free = freeArea(view, panels, { width, height });
    this.surface.moveTo(
      {
        x: free.x + Math.max((free.width - width) / 2, 0) - rect.x * scale,
        y: free.y + Math.max((free.height - height) / 2, 0) - rect.y * scale,
      },
      animated && !prefersReducedMotion(),
    );
  }

  /** Whether the panel of the selection covers the element and it can be shown beside the panels. */
  isCoveredBySelection(rect: Rect): boolean {
    const view = this.surface.area();
    const [from, to] = this.cornersInView(rect);
    const panels = panelsAt(view, this.surface.panels()?.coveredBySelection() ?? []);
    if (!panels.some((p) => overlaps(p, from, to))) return false;
    const all = panelsAt(view, this.covered());
    const size = { width: to.x - from.x, height: to.y - from.y };
    const free = freeArea(view, all, size);
    return free.width >= size.width && free.height >= size.height;
  }

  /** Whether a part of a node or group is in this view; true while the canvas is not laid out. */
  showsDiagram({ position, scale }: Viewport): boolean {
    const { width, height } = this.surface.area();
    if (width === 0 || height === 0) return true;
    const rects = this.surface.hasDocument()
      ? [...this.surface.places().values()]
      : this.surface.corners().map((corner) => ({ ...corner, width: 0, height: 0 }));
    const area = { x: 0, y: 0, width, height };
    const at = (x: number, y: number) => ({ x: position.x + x * scale, y: position.y + y * scale });
    return rects.some((rect) =>
      overlaps(area, at(rect.x, rect.y), at(rect.x + rect.width, rect.y + rect.height)),
    );
  }

  private covered(): readonly DOMRect[] {
    return this.surface.panels()?.covered() ?? [];
  }

  private keptClear(except?: Element): readonly DOMRect[] {
    return this.surface.panels()?.keptClear(except) ?? [];
  }

  /** The top left and bottom right corner of a part of the diagram, on the canvas. */
  private cornersInView({ x, y, width, height }: Rect): [CanvasPoint, CanvasPoint] {
    const { position, scale } = this.surface.transform();
    const at = (dx: number, dy: number) => ({
      x: position.x + dx * scale,
      y: position.y + dy * scale,
    });
    return [at(x, y), at(x + width, y + height)];
  }

  /** The top left corner of the nodes and groups. */
  private diagramOrigin(): CanvasPoint {
    const corners = this.surface.corners();
    return {
      x: Math.min(...corners.map(({ x }) => x)),
      y: Math.min(...corners.map(({ y }) => y)),
    };
  }
}

/** Two frames on, when f-flow has drawn and measured what changed. */
export function whenDrawn(then: () => void): void {
  requestAnimationFrame(() => requestAnimationFrame(then));
}

/** The bounds at 100 % of the nodes and groups in `element`, which are drawn at `scale`. */
export function drawnSize(element: Element, scale: number): Size {
  const boxes = [...element.querySelectorAll('.f-node, .f-group')].map((node) =>
    node.getBoundingClientRect(),
  );
  const span = (from: number[], to: number[]) => (Math.max(...to) - Math.min(...from)) / scale;
  return {
    width: span(
      boxes.map((box) => box.left),
      boxes.map((box) => box.right),
    ),
    height: span(
      boxes.map((box) => box.top),
      boxes.map((box) => box.bottom),
    ),
  };
}

/** Whether the canvas itself is at this point of the window: no node and no panel over it. */
export function isFreeAt(canvas: Element, x: number, y: number): boolean {
  const hit = canvas.ownerDocument.elementFromPoint(x, y);
  return !!hit && canvas.contains(hit) && !hit.closest('.f-node, .cx-minimap');
}

/** Panels in the coordinates of the window, relative to the canvas. */
function panelsAt(area: DOMRect, panels: readonly DOMRect[]): Rect[] {
  return panels.map((panel) => ({
    x: panel.left - area.left,
    y: panel.top - area.top,
    width: panel.width,
    height: panel.height,
  }));
}

function overlaps(panel: Rect, from: CanvasPoint, to: CanvasPoint): boolean {
  const { x, y, width, height } = panel;
  return from.x < x + width && to.x > x && from.y < y + height && to.y > y;
}

function prefersReducedMotion(): boolean {
  return globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}
