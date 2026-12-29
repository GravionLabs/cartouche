import { computed, inject, Injectable, signal } from '@angular/core';
import { DeviceStorage } from '../documents/device-storage';

export const SOURCE_MIN_WIDTH = 280;
const DEFAULT_WIDTH = 440;
const OPEN = 'cartouche.source-open';
const WIDTH = 'cartouche.source-width';

/** Whether the source panel is open and how wide it is: one for all documents, and remembered. */
@Injectable({ providedIn: 'root' })
export class SourcePanelState {
  private readonly storage = inject(DeviceStorage);
  private readonly opened = signal(this.storage.read(OPEN) === '1');
  private readonly wanted = signal(
    Math.max(SOURCE_MIN_WIDTH, Number(this.storage.read(WIDTH)) || DEFAULT_WIDTH),
  );
  /** What the window has room for, as `SourceResizer` last measured it. */
  private readonly room = signal(Infinity);

  private toggle?: HTMLElement;
  private flush?: () => void;

  readonly open = this.opened.asReadonly();
  /** As chosen, whatever room there is. */
  readonly wantedWidth = this.wanted.asReadonly();
  /** Never narrower than {@link SOURCE_MIN_WIDTH}, even if the room is. */
  readonly maxWidth = computed(() => Math.max(SOURCE_MIN_WIDTH, this.room()));
  /** As wide as chosen, as far as there is room: a larger window gets the chosen width back. */
  readonly width = computed(() => Math.min(this.wanted(), this.maxWidth()));

  setOpen(open: boolean): void {
    this.opened.set(open);
    this.storage.write(OPEN, open ? '1' : '0');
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

  /** What reads the text of a source panel outside the shell; the result forgets it. */
  registerFlush(flush: () => void): () => void {
    this.flush = flush;
    return () => {
      if (this.flush === flush) this.flush = undefined;
    };
  }

  /** Reads a text just typed in a source panel outside the shell. */
  flushDocked(): void {
    this.flush?.();
  }

  limit(width: number): void {
    this.room.set(Math.floor(width));
  }

  /** `max` is the room of a panel that is not beside the canvas of the shell. */
  resize(width: number, max = this.maxWidth()): void {
    this.wanted.set(Math.round(Math.max(SOURCE_MIN_WIDTH, Math.min(width, max))));
    this.storage.write(WIDTH, String(this.wanted()));
  }
}
