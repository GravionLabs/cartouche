// Copied and adapted from Ariadne (https://github.com/GravionLabs/ariadne):
// packages/viewer/src/saga-element.ts at commit 58d8016414153d1d95d87b334252690f5e75b6d6.

import type { DocumentPath, Point } from '@gravionlabs/cartouche-format';
import { pickableElements, type PickableElement } from './elements';
import { drawnLines } from './kinds';
import { fetchText, loadFailure, read, type ViewerError, ViewerFailure } from './load';
import { markTones, STYLES } from './styles';
import {
  fitView,
  PAN_STEP,
  panBy,
  revealBox,
  type View,
  ZOOM_STEP,
  zoomAt,
} from './view-transform';

export type ViewerTheme = 'light' | 'dark' | 'auto';

/**
 * Loads the text behind `src`. It rejects when that fails; a `status` number of the reason is shown as
 * the HTTP status. `signal` aborts when the file is no longer wanted.
 */
export type ViewerFetcher = (url: string, signal: AbortSignal) => Promise<string>;

/** The `load` event: the diagram was read and drawn. */
export interface DiagramLoadDetail {
  /** The id of its kind. */
  readonly kind: string;
}

/** The `select` event: the element the user picked, or `null` when they cleared the selection. */
export interface DiagramSelectDetail {
  readonly selection: {
    readonly id: string;
    /** Its place in the file. */
    readonly path: DocumentPath;
    /** Its value in the model of its kind. */
    readonly value: unknown;
  } | null;
}

const SVG = 'http://www.w3.org/2000/svg';
/** How far a pointer moves before a press is a drag and no longer a click. */
const DRAG_THRESHOLD = 5;

/** Without a DOM (server rendering) the module still loads; the element just cannot exist. */
const Base: typeof HTMLElement =
  typeof HTMLElement === 'undefined' ? (class {} as unknown as typeof HTMLElement) : HTMLElement;

let instances = 0;

/**
 * `<cartouche-diagram>`: shows one diagram read-only, in a shadow root.
 *
 * - `src`: the address of a diagram file, fetched; `source`: its text (wins over `src`);
 * - `theme`: `light`, `dark` or `auto` (the default, follows `prefers-color-scheme`); the colors are
 *   `--cartouche-background`, `-card`, `-border`, `-text`, `-muted`, `-primary`, `-focus` and
 *   `-selection`;
 * - `selection` (property): the id of the picked element, or `null`;
 * - `fetcher` (property): how `src` is loaded, `fetch` when not set.
 *
 * Events `load`, `error` and `select`. Only `select` bubbles: like the events of an image, `load` and
 * `error` stay on the element, so that a file that cannot be read is no error of the page. Zoom with the wheel, a pinch, the buttons or `+`
 * and `-`; pan by dragging or with the arrow keys; `0` fits. Tab goes through the elements, Enter or
 * Space picks one, Escape clears.
 */
export class CartoucheDiagramElement extends Base {
  static readonly observedAttributes = ['src', 'source'];

  /** Set it to load `src` in another way, e.g. with the HTTP client of an app. */
  // `declare`: a class field would overwrite one that was set before the element was defined.
  declare fetcher?: ViewerFetcher;

  readonly #prefix = `cartouche-${++instances}-`;
  readonly #viewport: HTMLElement;
  readonly #stage: HTMLElement;
  readonly #toolbar: HTMLElement;
  readonly #status: HTMLElement;

  #elements: readonly PickableElement[] = [];
  /** The size of the drawing and where its top-left corner is in the coordinates of the layout. */
  #box = { x: 0, y: 0, width: 0, height: 0 };
  #view: View = { scale: 1, x: 0, y: 0 };
  /** Once the user zoomed or panned, a resize no longer fits the drawing again. */
  #moved = false;
  #selection: string | null = null;
  /** Whether there is a drawing, to which the selection then belongs. */
  #shown = false;
  #scheduled = false;
  #request = 0;
  #abort?: AbortController;
  #resize?: ResizeObserver;

  constructor() {
    super();
    const root = this.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>${STYLES}</style>
<div class="viewport" part="viewport" tabindex="0" role="group" aria-label="Diagram">
  <div class="stage" part="diagram"></div>
  <div class="toolbar" part="toolbar" role="toolbar" aria-label="Zoom" hidden>
    <button type="button" part="button" data-action="zoom-in" aria-label="Zoom in" title="Zoom in">+</button>
    <button type="button" part="button" data-action="zoom-out" aria-label="Zoom out" title="Zoom out">−</button>
    <button type="button" part="button" data-action="fit" aria-label="Fit to view" title="Fit to view">⤢</button>
  </div>
  <div class="status" part="status" role="status"></div>
</div>`;
    const find = (selector: string) => root.querySelector<HTMLElement>(selector)!;
    this.#viewport = find('.viewport');
    this.#stage = find('.stage');
    this.#toolbar = find('.toolbar');
    this.#status = find('.status');
    this.#listen();
  }

  get src(): string | null {
    return this.getAttribute('src');
  }
  set src(value: string | null) {
    this.#reflect('src', value);
  }

  get source(): string | null {
    return this.getAttribute('source');
  }
  set source(value: string | null) {
    this.#reflect('source', value);
  }

  get theme(): ViewerTheme {
    const value = this.getAttribute('theme');
    return value === 'light' || value === 'dark' ? value : 'auto';
  }
  set theme(value: ViewerTheme | null) {
    this.#reflect('theme', value);
  }

  /**
   * The id of the picked element. Setting it does not fire `select`. Set before the drawing exists, it
   * is marked once the diagram is loaded, and dropped if the diagram has no element with this id.
   */
  get selection(): string | null {
    return this.#selection;
  }
  set selection(value: string | null) {
    this.#selection = value;
    this.#mark();
  }

  connectedCallback(): void {
    // Properties set before the element was defined hide the accessors.
    for (const name of ['src', 'source', 'theme', 'selection'] as const) {
      if (!Object.hasOwn(this, name)) continue;
      const value = this[name];
      delete (this as Partial<Record<typeof name, unknown>>)[name];
      Object.assign(this, { [name]: value });
    }
    if (typeof ResizeObserver !== 'undefined') {
      this.#resize = new ResizeObserver(() => {
        if (!this.#moved) this.fit();
      });
      this.#resize.observe(this.#viewport);
    }
    this.#schedule();
  }

  disconnectedCallback(): void {
    this.#resize?.disconnect();
    this.#abort?.abort();
    this.#request++;
  }

  attributeChangedCallback(): void {
    // The selection of the old drawing goes with it; one set from here on is for the next one.
    if (this.#shown) {
      this.#shown = false;
      this.selection = null;
    }
    // Also for the same value again, e.g. to load once more after an error.
    this.#schedule();
  }

  zoomIn(): void {
    this.#zoom(ZOOM_STEP);
  }

  zoomOut(): void {
    this.#zoom(1 / ZOOM_STEP);
  }

  /** Shows the whole diagram, centered above the buttons. */
  fit(): void {
    this.#moved = false;
    const buttons = this.#toolbar.offsetHeight;
    this.#setView(fitView(this.#box, this.#extent(), buttons && buttons + 10));
  }

  #reflect(name: string, value: string | null | undefined): void {
    if (value === null || value === undefined) this.removeAttribute(name);
    else this.setAttribute(name, value);
  }

  /** Attributes usually arrive together; load once after they all did. */
  #schedule(): void {
    if (this.#scheduled || !this.isConnected) return;
    this.#scheduled = true;
    queueMicrotask(() => {
      this.#scheduled = false;
      if (this.isConnected) void this.#load();
    });
  }

  async #load(): Promise<void> {
    const request = ++this.#request;
    this.#abort?.abort();
    const { source, src } = this;
    this.#clear();
    if (source === null && src === null) return;
    this.#showStatus('Loading…', 'loading');
    try {
      let text = source;
      if (text === null) {
        this.#abort = new AbortController();
        const fetcher = this.fetcher ?? fetchText;
        text = await fetcher(src!, this.#abort.signal).catch((reason: unknown) => {
          throw loadFailure(reason);
        });
      }
      // A newer request took over.
      if (request !== this.#request) return;
      const kind = this.#show(text);
      this.#emit<DiagramLoadDetail>('load', { kind });
    } catch (error) {
      if (request !== this.#request) return;
      const detail: ViewerError =
        error instanceof ViewerFailure
          ? error.detail
          : { reason: 'draw', message: 'The diagram could not be drawn.' };
      this.#clear();
      this.#showStatus(detail.message, 'error');
      this.#emit('error', detail);
    }
  }

  /** Draws the text and returns the id of its kind. */
  #show(text: string): string {
    const { kind, model } = read(text);
    // Always the dark drawing, compared with the light one: see `markTones`. The renderers escape
    // every text of the file.
    const svg = (theme: 'light' | 'dark') => kind.svg(model, { theme, idPrefix: this.#prefix });
    this.#stage.innerHTML = markTones(svg('dark'), svg('light'));
    const drawing = this.#stage.querySelector('svg')!;
    drawing.classList.add('drawing');
    const viewBox = drawing.getAttribute('viewBox')!;
    const [x, y, width, height] = viewBox.split(' ').map(Number) as [
      number,
      number,
      number,
      number,
    ];
    this.#box = { x, y, width, height };
    this.#elements = pickableElements(kind, model, drawnLines(kind.id, model));
    this.#stage.append(hitLayer(this.#elements, viewBox, width, height));

    const title = drawing.querySelector('title')?.textContent?.trim();
    this.#viewport.setAttribute('aria-label', title ? `${kind.label}: ${title}` : kind.label);
    this.#toolbar.hidden = false;
    this.#showStatus('', '');
    this.#shown = true;
    if (!this.#elements.some(({ id }) => id === this.#selection)) this.#selection = null;
    this.#mark();
    this.fit();
    return kind.id;
  }

  #clear(): void {
    this.#elements = [];
    this.#box = { x: 0, y: 0, width: 0, height: 0 };
    this.#stage.replaceChildren();
    this.#viewport.setAttribute('aria-label', 'Diagram');
    this.#toolbar.hidden = true;
    this.#showStatus('', '');
  }

  #showStatus(message: string, state: '' | 'loading' | 'error'): void {
    this.#status.textContent = message;
    this.#status.setAttribute('role', state === 'error' ? 'alert' : 'status');
    this.toggleAttribute('aria-busy', state === 'loading');
  }

  #emit<T>(type: 'load' | 'error' | 'select', detail: T): void {
    // A bubbling `error` would reach `window.onerror` of the page.
    const bubbles = type === 'select';
    this.dispatchEvent(new CustomEvent<T>(type, { detail, bubbles, composed: bubbles }));
  }

  #mark(): void {
    for (const hit of this.#stage.querySelectorAll('[data-element-id]')) {
      const selected = hit.getAttribute('data-element-id') === this.#selection;
      hit.setAttribute('aria-pressed', String(selected));
    }
  }

  /** What the user picks; picking it again, or nothing, clears the selection. */
  #pick(target: EventTarget | undefined): void {
    const hit = target instanceof Element ? target.closest('[data-element-id]') : null;
    const id = hit?.getAttribute('data-element-id') ?? null;
    this.#select(id === this.#selection ? null : id);
  }

  #select(id: string | null): void {
    if (id === this.#selection) return;
    this.selection = id;
    const element = this.#elements.find((e) => e.id === id);
    this.#emit<DiagramSelectDetail>('select', {
      selection: element ? { id: element.id, path: element.path, value: element.value } : null,
    });
  }

  /** Pans just enough to bring the element with the focus into view. */
  #reveal(target: Element): void {
    // Only for the keyboard. A press focuses too, and a pan before the release would move the
    // element away from under the pointer, so that the click picks something else.
    if (!target.matches(':focus-visible')) return;
    const id = target.getAttribute('data-element-id');
    const rect = this.#elements.find((e) => e.id === id)?.rect;
    if (!rect) return;
    const { scale, x, y } = this.#view;
    const box = {
      x: x + (rect.x - this.#box.x) * scale,
      y: y + (rect.y - this.#box.y) * scale,
      width: rect.width * scale,
      height: rect.height * scale,
    };
    const next = revealBox(this.#view, box, this.#extent());
    if (next.x === x && next.y === y) return;
    this.#moved = true;
    this.#setView(next);
  }

  #extent() {
    return { width: this.#viewport.clientWidth, height: this.#viewport.clientHeight };
  }

  #setView(view: View): void {
    this.#view = view;
    this.#stage.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.scale})`;
  }

  #zoom(factor: number, anchor?: Point): void {
    if (!this.#box.width) return;
    const { width, height } = this.#extent();
    this.#moved = true;
    this.#setView(zoomAt(this.#view, factor, anchor ?? { x: width / 2, y: height / 2 }));
  }

  #pan(dx: number, dy: number): void {
    if (!this.#box.width) return;
    this.#moved = true;
    this.#setView(panBy(this.#view, dx, dy));
  }

  #listen(): void {
    const viewport = this.#viewport;
    const toolbar = this.#toolbar;
    /** Whether the event came from the buttons, which take their own pointer and key events. */
    const onButtons = (event: Event) => event.composedPath().includes(toolbar);
    const point = ({ clientX, clientY }: MouseEvent): Point => {
      const box = viewport.getBoundingClientRect();
      return { x: clientX - box.left, y: clientY - box.top };
    };

    toolbar.addEventListener('click', (event) => {
      const button = (event.target as Element).closest('[data-action]');
      const action = button?.getAttribute('data-action');
      if (action === 'zoom-in') this.zoomIn();
      else if (action === 'zoom-out') this.zoomOut();
      else if (action === 'fit') this.fit();
    });

    viewport.addEventListener(
      'wheel',
      (event) => {
        if (!this.#box.width) return;
        event.preventDefault();
        this.#zoom(Math.exp(-event.deltaY * 0.0015), point(event));
      },
      { passive: false },
    );

    /** The pointers that are down: one drags, two pinch. */
    const pointers = new Map<number, Point>();
    let start: Point = { x: 0, y: 0 };
    let dragged = false;
    const release = (event: PointerEvent) => {
      pointers.delete(event.pointerId);
      if (pointers.size === 0) viewport.classList.remove('dragging');
    };
    const beginDrag = (id: number) => {
      dragged = true;
      // Not on press: a captured pointer would click the viewport instead of the element.
      try {
        viewport.setPointerCapture?.(id);
      } catch {
        // The pointer is gone already: the drag works without the capture, within the element.
      }
      viewport.classList.add('dragging');
    };
    viewport.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || onButtons(event)) return;
      if (pointers.size === 0) {
        start = point(event);
        dragged = false;
      }
      pointers.set(event.pointerId, point(event));
      if (pointers.size > 1) for (const id of pointers.keys()) beginDrag(id);
    });
    viewport.addEventListener('pointermove', (event) => {
      const before = pointers.get(event.pointerId);
      if (!before) return;
      const now = point(event);
      if (!dragged) {
        if (Math.hypot(now.x - start.x, now.y - start.y) < DRAG_THRESHOLD) return;
        beginDrag(event.pointerId);
      }
      const other = [...pointers].find(([id]) => id !== event.pointerId)?.[1];
      pointers.set(event.pointerId, now);
      if (!other) {
        this.#pan(now.x - before.x, now.y - before.y);
        return;
      }
      // Two fingers: zoom by how far apart they are, and follow their middle.
      const apart = (a: Point) => Math.hypot(a.x - other.x, a.y - other.y) || 1;
      this.#pan((now.x - before.x) / 2, (now.y - before.y) / 2);
      this.#zoom(apart(now) / apart(before), {
        x: (now.x + other.x) / 2,
        y: (now.y + other.y) / 2,
      });
    });
    viewport.addEventListener('pointerup', release);
    viewport.addEventListener('pointercancel', release);
    // Without a capture, a pointer that leaves is not heard of again.
    viewport.addEventListener('pointerleave', release);

    viewport.addEventListener('click', (event) => {
      // `detail` is 0 for a click without a pointer, e.g. by a screen reader.
      if ((dragged && event.detail > 0) || onButtons(event) || !this.#box.width) return;
      this.#pick(event.composedPath()[0]);
    });

    viewport.addEventListener('keydown', (event) => {
      if (onButtons(event) || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.composedPath()[0];
      const step = event.shiftKey ? PAN_STEP * 3 : PAN_STEP;
      const actions: Record<string, () => void> = {
        ArrowLeft: () => this.#pan(step, 0),
        ArrowRight: () => this.#pan(-step, 0),
        ArrowUp: () => this.#pan(0, step),
        ArrowDown: () => this.#pan(0, -step),
        '+': () => this.zoomIn(),
        '=': () => this.zoomIn(),
        '-': () => this.zoomOut(),
        _: () => this.zoomOut(),
        '0': () => this.fit(),
        Escape: () => this.#select(null),
      };
      if (target !== viewport) actions['Enter'] = actions[' '] = () => this.#pick(target);
      const action = actions[event.key];
      if (!action) return;
      event.preventDefault();
      action();
    });

    viewport.addEventListener('focusin', (event) => this.#reveal(event.target as Element));
  }
}

/** Invisible shapes over the drawing that take the pointer and the focus, one for each element. */
function hitLayer(
  elements: readonly PickableElement[],
  viewBox: string,
  width: number,
  height: number,
): SVGSVGElement {
  const create = <K extends keyof SVGElementTagNameMap>(
    tag: K,
    attributes: Record<string, string>,
  ): SVGElementTagNameMap[K] => {
    const element = document.createElementNS(SVG, tag);
    for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
    return element;
  };
  const layer = create('svg', {
    class: 'hits',
    viewBox,
    width: String(width),
    height: String(height),
  });
  for (const { id, label, rect, line } of elements) {
    const group = create('g', {
      class: 'hit',
      'data-element-id': id,
      tabindex: '0',
      role: 'button',
      'aria-label': label,
    });
    group.append(
      line
        ? create('path', { d: line.map((p, i) => `${i ? 'L' : 'M'}${p.x} ${p.y}`).join(' ') })
        : create('rect', {
            x: String(rect.x),
            y: String(rect.y),
            width: String(rect.width),
            height: String(rect.height),
          }),
    );
    layer.append(group);
  }
  return layer;
}

/** Registers `<cartouche-diagram>` once; safe to call again and without a DOM. */
export function defineCartoucheDiagram(): void {
  if (typeof customElements === 'undefined' || customElements.get('cartouche-diagram')) return;
  customElements.define('cartouche-diagram', CartoucheDiagramElement);
}
