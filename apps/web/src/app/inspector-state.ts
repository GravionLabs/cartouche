import { computed, DOCUMENT, inject, Injectable, signal } from '@angular/core';
import { SidebarState } from './sidebar-state';

export const INSPECTOR_MIN_WIDTH = 240;
const INSPECTOR_MAX_WIDTH = 640;
const DEFAULT_WIDTH = 320;
/** From this width of the window on the inspector is docked, below it floats (ADR 0016). */
const DOCKED_FROM = 800;
/** What the activity bar, the rail, the splitters and the gaps of the frame take. */
const FRAME = 112;
/** What the editor keeps beside the docked panel and the sidebar, where the window allows that. */
const EDITOR_MIN_WIDTH = 320;
export const INSPECTOR_OPEN_KEY = 'cartouche.inspector-open';
export const INSPECTOR_WIDTH_KEY = 'cartouche.inspector-width';

/**
 * Whether the inspector is docked in the right panel, and whether that is open and how wide it is,
 * both remembered.
 */
@Injectable({ providedIn: 'root' })
export class InspectorState {
  private readonly document = inject(DOCUMENT);
  private readonly window = this.document.defaultView!;
  private readonly sidebar = inject(SidebarState);
  private readonly windowWidth = signal(this.window.innerWidth);
  private readonly chosen = signal(recall(INSPECTOR_OPEN_KEY) !== '0');
  /** Open for what is read in it, until the rail is used again; not remembered. */
  private readonly revealed = signal(false);
  private readonly wanted = signal(
    clamp(Number(recall(INSPECTOR_WIDTH_KEY)) || DEFAULT_WIDTH, INSPECTOR_MAX_WIDTH),
  );

  readonly docked = computed(() => this.windowWidth() >= DOCKED_FROM);
  readonly open = computed(() => this.chosen() || this.revealed());
  readonly maxWidth = computed(() => {
    const sidebar = this.sidebar.open() ? this.sidebar.width() : 0;
    return clamp(this.windowWidth() - FRAME - sidebar - EDITOR_MIN_WIDTH, INSPECTOR_MAX_WIDTH);
  });
  /** As wide as chosen, as far as there is room. */
  readonly width = computed(() => Math.min(this.wanted(), this.maxWidth()));

  setOpen(open: boolean): void {
    this.revealed.set(false);
    this.chosen.set(open);
    remember(INSPECTOR_OPEN_KEY, open ? '1' : '0');
  }

  /**
   * Opens or closes the panel, as its rail does. A field of the inspector commits first: the menu
   * closes the panel while the field still has the focus.
   */
  toggle(): void {
    if (this.open()) this.commitField();
    this.setOpen(!this.open());
  }

  reveal(): void {
    this.revealed.set(true);
  }

  setWidth(width: number): void {
    this.wanted.set(clamp(width, this.maxWidth()));
    remember(INSPECTOR_WIDTH_KEY, String(this.wanted()));
  }

  /**
   * After the window changed its size. A field of the inspector commits before the inspector moves
   * between the panel and the canvas, which makes a new one.
   */
  measure(): void {
    const width = this.window.innerWidth;
    if (width >= DOCKED_FROM !== this.docked()) this.commitField();
    this.windowWidth.set(width);
  }

  private commitField(): void {
    const focused = this.document.activeElement as HTMLElement | null;
    if (focused?.closest('cx-inspector-frame')) focused.blur();
  }
}

function clamp(width: number, max: number): number {
  return Math.round(Math.max(INSPECTOR_MIN_WIDTH, Math.min(width, max)));
}

// A browser may refuse to store; the panel then forgets with the page.
function recall(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function remember(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // See above.
  }
}
