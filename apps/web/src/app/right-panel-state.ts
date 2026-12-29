import { computed, DOCUMENT, inject, Injectable, linkedSignal, signal } from '@angular/core';
import { SOURCE_MIN_WIDTH, SourcePanelState } from '@gravionlabs/cartouche-editor';
import { SidebarState } from './sidebar-state';

/** What the right panel of the frame can show. */
export type RightPanel = 'inspector' | 'source';

export const INSPECTOR_MIN_WIDTH = 240;
const INSPECTOR_MAX_WIDTH = 640;
const DEFAULT_WIDTH = 320;
/** From this width of the window on the panel is docked, below it the inspector floats (ADR 0016). */
const DOCKED_FROM = 800;
/** What the activity bar, the rail, the splitters and the gaps of the frame take. */
const FRAME = 112;
/** What the editor keeps beside the docked panel and the sidebar, where the window allows that. */
const EDITOR_MIN_WIDTH = 320;
export const INSPECTOR_OPEN_KEY = 'cartouche.inspector-open';
export const INSPECTOR_WIDTH_KEY = 'cartouche.inspector-width';

/**
 * Which of the inspector and the source the right panel shows, whether it is open and how wide each
 * is, all remembered. That the source is shown, and its width, are those of `SourcePanelState`,
 * which the narrow window shares: so the two layouts agree, and what was stored before the source
 * was in this panel holds.
 */
@Injectable({ providedIn: 'root' })
export class RightPanelState {
  private readonly document = inject(DOCUMENT);
  private readonly window = this.document.defaultView!;
  private readonly sidebar = inject(SidebarState);
  private readonly source = inject(SourcePanelState);
  private readonly windowWidth = signal(this.window.innerWidth);
  private readonly inspectorOpen = signal(recall(INSPECTOR_OPEN_KEY) !== '0');
  /** The inspector, for what is read in it, until the rail is used again; not remembered. */
  private readonly revealed = signal(false);
  private readonly inspectorWidth = signal(
    clamp(
      Number(recall(INSPECTOR_WIDTH_KEY)) || DEFAULT_WIDTH,
      INSPECTOR_MIN_WIDTH,
      INSPECTOR_MAX_WIDTH,
    ),
  );

  readonly docked = computed(() => this.windowWidth() >= DOCKED_FROM);
  /** What the docked panel shows; `null` while it is closed. */
  readonly shown = computed<RightPanel | null>(() => {
    if (this.revealed()) return 'inspector';
    if (this.source.open()) return 'source';
    return this.inspectorOpen() ? 'inspector' : null;
  });
  readonly open = computed(() => this.shown() !== null);
  /** Whose width and name the panel has, also while it is closed. */
  readonly panel = computed<RightPanel>(() => this.shown() ?? 'inspector');
  /**
   * Whether the source is in the panel, shown or hidden behind the inspector: from the first time it
   * is shown until the panel closes. A source that was never shown is not loaded.
   */
  readonly holdsSource = linkedSignal<RightPanel | null, boolean>({
    source: this.shown,
    computation: (shown, before) =>
      shown === 'source' || (shown !== null && (before?.value ?? false)),
  });
  readonly minWidth = computed(() =>
    this.panel() === 'source' ? SOURCE_MIN_WIDTH : INSPECTOR_MIN_WIDTH,
  );
  readonly maxWidth = computed(() => {
    const sidebar = this.sidebar.open() ? this.sidebar.width() : 0;
    const room = this.windowWidth() - FRAME - sidebar - EDITOR_MIN_WIDTH;
    const most = this.panel() === 'source' ? Infinity : INSPECTOR_MAX_WIDTH;
    return clamp(room, this.minWidth(), most);
  });
  /** As wide as chosen, as far as there is room. */
  readonly width = computed(() => {
    const wanted = this.panel() === 'source' ? this.source.wantedWidth() : this.inspectorWidth();
    return Math.min(wanted, this.maxWidth());
  });

  /**
   * Shows one of the two, or closes the panel with `null`. A field of the inspector commits first:
   * it may still have the focus, as the menu leaves it there.
   */
  show(panel: RightPanel | null): void {
    if (this.shown() === 'inspector' && panel !== 'inspector') this.commitField();
    this.revealed.set(false);
    this.source.setOpen(panel === 'source');
    // Behind the source, what was chosen for the inspector stays.
    if (panel === 'source') return;
    this.inspectorOpen.set(panel === 'inspector');
    remember(INSPECTOR_OPEN_KEY, panel === 'inspector' ? '1' : '0');
  }

  /**
   * What the rail and the commands do: closes the one shown, shows the other one. In a narrow
   * window, which has no panel, the source opens and closes beside the canvas.
   */
  toggle(panel: RightPanel): void {
    if (!this.docked()) {
      if (panel === 'source') this.source.setOpen(!this.source.open());
      return;
    }
    this.show(this.shown() === panel ? null : panel);
  }

  /** Opens or closes the panel, as the frame asks. */
  setOpen(open: boolean): void {
    if (open !== this.open()) this.show(open ? 'inspector' : null);
  }

  reveal(): void {
    this.revealed.set(true);
  }

  setWidth(width: number): void {
    if (this.panel() === 'source') {
      this.source.resize(width, this.maxWidth());
      return;
    }
    this.inspectorWidth.set(clamp(width, INSPECTOR_MIN_WIDTH, this.maxWidth()));
    remember(INSPECTOR_WIDTH_KEY, String(this.inspectorWidth()));
  }

  /**
   * After the window changed its size. A field of the inspector commits before the inspector moves
   * between the panel and the canvas, which makes a new one.
   */
  measure(): void {
    const width = this.window.innerWidth;
    if (width >= DOCKED_FROM !== this.docked()) {
      this.commitField();
      this.revealed.set(false);
    }
    this.windowWidth.set(width);
  }

  private commitField(): void {
    const focused = this.document.activeElement as HTMLElement | null;
    if (focused?.closest('cx-inspector-frame')) focused.blur();
  }
}

function clamp(width: number, min: number, max: number): number {
  return Math.round(Math.max(min, Math.min(width, max)));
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
