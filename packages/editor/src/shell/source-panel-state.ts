import { computed, Injectable, signal } from '@angular/core';

export const SOURCE_MIN_WIDTH = 280;
const DEFAULT_WIDTH = 440;
const OPEN = 'cartouche.source-open';
const WIDTH = 'cartouche.source-width';

/** Whether the source panel is open and how wide it is: one for all documents, and remembered. */
@Injectable({ providedIn: 'root' })
export class SourcePanelState {
  private readonly opened = signal(recall(OPEN) === '1');
  private readonly wanted = signal(
    Math.max(SOURCE_MIN_WIDTH, Number(recall(WIDTH)) || DEFAULT_WIDTH),
  );
  /** What the window has room for, as `SourceResizer` last measured it. */
  private readonly room = signal(Infinity);

  private toggle?: HTMLElement;

  readonly open = this.opened.asReadonly();
  /** Never narrower than {@link SOURCE_MIN_WIDTH}, even if the room is. */
  readonly maxWidth = computed(() => Math.max(SOURCE_MIN_WIDTH, this.room()));
  /** As wide as chosen, as far as there is room: a larger window gets the chosen width back. */
  readonly width = computed(() => Math.min(this.wanted(), this.maxWidth()));

  setOpen(open: boolean): void {
    this.opened.set(open);
    remember(OPEN, open ? '1' : '0');
  }

  /** The button that opens the panel, which may be far from it; the result forgets it. */
  registerToggle(button: HTMLElement): () => void {
    this.toggle = button;
    return () => {
      if (this.toggle === button) this.toggle = undefined;
    };
  }

  /** Closes the panel and gives the focus back to its button. */
  close(): void {
    this.setOpen(false);
    this.toggle?.focus();
  }

  limit(width: number): void {
    this.room.set(Math.floor(width));
  }

  resize(width: number): void {
    this.wanted.set(Math.round(Math.max(SOURCE_MIN_WIDTH, Math.min(width, this.maxWidth()))));
    remember(WIDTH, String(this.wanted()));
  }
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
