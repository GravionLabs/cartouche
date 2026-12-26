import { computed, DOCUMENT, inject, Injectable, signal } from '@angular/core';

export const SIDEBAR_MIN_WIDTH = 160;
const SIDEBAR_MAX_WIDTH = 480;
const DEFAULT_WIDTH = 260;
/** From this width of the window on the sidebar is docked, below it overlays (ADR 0016). */
const DOCKED_FROM = 800;
/** What the activity bar, the splitter and the gaps of the frame take beside the sidebar. */
const BESIDE = 64;
export const SIDEBAR_OPEN_KEY = 'cartouche.sidebar-open';
export const SIDEBAR_WIDTH_KEY = 'cartouche.sidebar-width';

/**
 * Whether the sidebar is open and how wide it is, remembered. In a narrow window it starts closed,
 * and opening it there is not remembered: the docked sidebar stays as it was.
 */
@Injectable({ providedIn: 'root' })
export class SidebarState {
  private readonly window = inject(DOCUMENT).defaultView!;
  private readonly windowWidth = signal(this.window.innerWidth);
  private readonly docked = signal(recall(SIDEBAR_OPEN_KEY) !== '0');
  private readonly overlaid = signal(false);
  private readonly wanted = signal(
    clamp(Number(recall(SIDEBAR_WIDTH_KEY)) || DEFAULT_WIDTH, SIDEBAR_MAX_WIDTH),
  );

  readonly narrow = computed(() => this.windowWidth() < DOCKED_FROM);
  readonly open = computed(() => (this.narrow() ? this.overlaid() : this.docked()));
  /** A narrow window leaves the sidebar no more than what is beside the activity bar. */
  readonly maxWidth = computed(() =>
    this.narrow() ? clamp(this.windowWidth() - BESIDE, SIDEBAR_MAX_WIDTH) : SIDEBAR_MAX_WIDTH,
  );
  /** As wide as chosen, as far as there is room. */
  readonly width = computed(() => Math.min(this.wanted(), this.maxWidth()));

  setOpen(open: boolean): void {
    if (this.narrow()) {
      this.overlaid.set(open);
      return;
    }
    this.docked.set(open);
    remember(SIDEBAR_OPEN_KEY, open ? '1' : '0');
  }

  setWidth(width: number): void {
    this.wanted.set(clamp(width, this.maxWidth()));
    remember(SIDEBAR_WIDTH_KEY, String(this.wanted()));
  }

  /** After the window changed its size. */
  measure(): void {
    const narrow = this.narrow();
    this.windowWidth.set(this.window.innerWidth);
    if (this.narrow() !== narrow) this.overlaid.set(false);
  }
}

function clamp(width: number, max: number): number {
  return Math.round(Math.max(SIDEBAR_MIN_WIDTH, Math.min(width, max)));
}

// A browser may refuse to store; the sidebar then forgets with the page.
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
