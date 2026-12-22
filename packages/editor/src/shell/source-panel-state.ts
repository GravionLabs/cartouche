import { Injectable, signal } from '@angular/core';

export const SOURCE_MIN_WIDTH = 280;
const DEFAULT_WIDTH = 440;
const OPEN = 'cartouche.source-open';
const WIDTH = 'cartouche.source-width';

/** Whether the source panel is open and how wide it is: one for all documents, and remembered. */
@Injectable({ providedIn: 'root' })
export class SourcePanelState {
  private readonly opened = signal(recall(OPEN) === '1');
  private readonly wide = signal(
    Math.max(SOURCE_MIN_WIDTH, Number(recall(WIDTH)) || DEFAULT_WIDTH),
  );

  private toggle?: HTMLElement;

  readonly open = this.opened.asReadonly();
  readonly width = this.wide.asReadonly();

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

  /** Never narrower than {@link SOURCE_MIN_WIDTH}, even if that is more than `max`. */
  resize(width: number, max: number): void {
    this.wide.set(Math.round(Math.max(SOURCE_MIN_WIDTH, Math.min(width, max))));
    remember(WIDTH, String(this.wide()));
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
