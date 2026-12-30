/** A press that ends farther from where it began, in px, is a drag and not a click. */
const CLICK_SLOP = 4;

/** Within this time, in ms, a second click makes a double click of the first. */
export const DOUBLE_CLICK_TIME = 500;

/** Held with a click; they select nothing themselves. */
const MODIFIERS = new Set(['Alt', 'AltGraph', 'Control', 'Meta', 'Shift']);

/** A point of the window. */
export interface WindowPoint {
  readonly x: number;
  readonly y: number;
}

/** Where the pointer is. */
export const pointOf = ({ clientX, clientY }: MouseEvent): WindowPoint => ({
  x: clientX,
  y: clientY,
});

/** The elements under a press, which a drag takes along. */
export interface GrabbedElements {
  readonly pressed: string;
  readonly ids: readonly string[];
  /** Whether Escape has ended their drag, so that they go back. */
  readonly givenUp: boolean;
  /** Whether Alt was held at the release. */
  readonly alt: boolean;
}

/** A click that has selected an element, while a second one may follow. */
export interface SelectingClick {
  readonly id: string;
  readonly at: WindowPoint;
}

/** No second click can make a double click of this one any more. */
export interface SettledClick {
  readonly id: string;
  /** Whether the press after it has become a drag. */
  readonly dragged: boolean;
}

/** What the end of a press leads to. */
export interface Release {
  /** The press was a click that selected an element. */
  readonly click?: SelectingClick;
  /** The click before had waited for this press to end. */
  readonly settled?: SettledClick;
}

/**
 * What the pointer and the keyboard are doing on the canvas: a click, a drag of elements or of a
 * line, a drag that was given up, or a move by key. It is told of the events in their order and
 * knows neither the DOM nor what the ids stand for. The time after a click is measured outside, see
 * {@link timeOver}.
 */
export class Gesture {
  /** The last press: whether it still holds, and whether it has moved. */
  private last = { at: { x: 0, y: 0 } as WindowPoint, down: false, dragged: false };
  /** Whether the press before that one has moved. */
  private draggedBefore = false;
  private grabbed: GrabbedElements | undefined;
  /** Whether the press is on a dot or on the handle of a line, and whether that was given up. */
  private line: 'active' | 'givenUp' | undefined;
  private lastByKey = false;
  /** The element a press has selected, until the press is over. */
  private selected: string | undefined;
  /** The click whose second half may still come. */
  private awaited: SelectingClick | undefined;
  /** Whether the time for that second half has passed. */
  private over = false;

  /** Whether the last input was a key, not a pointer. */
  get byKeyboard(): boolean {
    return this.lastByKey;
  }

  /** Where the last press began. */
  get pressedAt(): WindowPoint {
    return this.last.at;
  }

  /** The elements the last press drags or has dragged; none once a key follows it. */
  get draggedElements(): GrabbedElements | undefined {
    return this.last.dragged ? this.grabbed : undefined;
  }

  /** Whether the line that was drawn, or the end of one that was moved, was given up. */
  get lineGivenUp(): boolean {
    return this.line === 'givenUp';
  }

  /**
   * Whether the last press has drawn a line, or moved the end of one, and was let go. Not for one
   * given up, nor for one that ends without a release, as when the browser takes the pointer away.
   */
  get lineLetGo(): boolean {
    return this.line === 'active' && this.last.dragged && !this.last.down;
  }

  /** Whether neither of the last two presses was a drag. */
  get doubleClicked(): boolean {
    return !this.draggedBefore && !this.last.dragged;
  }

  /** `onLine` says that the press is on a dot, where a line begins, or on the handle of a line. */
  press(at: WindowPoint, button: number, onLine: boolean): void {
    this.lastByKey = false;
    // A right press opens the menu; it neither drags nor clicks.
    if (button === 2) return;
    this.draggedBefore = this.last.dragged;
    this.last = { at, down: true, dragged: false };
    this.grabbed = undefined;
    this.line = onLine ? 'active' : undefined;
  }

  /** The press is on the element `pressed`, and a drag takes `ids` along, unless it draws a line. */
  grab(pressed: string, ids: readonly string[]): void {
    if (!this.line) this.grabbed = { pressed, ids, givenUp: false, alt: false };
  }

  /**
   * Returns whether the press is a drag. One that has been far from where it began stays a drag, also
   * when it ends there again.
   */
  move(to: WindowPoint): boolean {
    if (!this.last.down) return false;
    this.last.dragged ||= isFar(this.last.at, to);
    return this.last.dragged;
  }

  /** The press has selected this element. Returns the click if the press is over already. */
  select(id: string): SelectingClick | undefined {
    this.selected = id;
    return this.click();
  }

  /** `undefined` when no press held. */
  release(at: WindowPoint, alt: boolean): Release | undefined {
    if (!this.last.down) return undefined;
    this.move(at);
    this.last.down = false;
    if (this.grabbed) this.grabbed = { ...this.grabbed, alt };
    return { click: this.click(), settled: this.settle() };
  }

  /** Returns false for a modifier, which does nothing by itself. */
  key(key: string, repeat: boolean): boolean {
    if (MODIFIERS.has(key)) return false;
    // A held key repeats while a pointer is down, and a click is reported only when it is up.
    if (!repeat) this.lastByKey = true;
    // A move by key is none of the pointer.
    if (!this.last.down) {
      this.line = undefined;
      this.grabbed = undefined;
    }
    return true;
  }

  /**
   * Returns what Escape gives up: the drag of the elements or of the line, `nothing` when that was
   * given up before and the press still holds, and `undefined` when Escape is not for the drag.
   */
  escape(): 'elements' | 'line' | 'nothing' | undefined {
    if (!this.last.down || !this.last.dragged || (!this.grabbed && !this.line)) return undefined;
    if (this.grabbed?.givenUp || this.lineGivenUp) return 'nothing';
    if (this.grabbed) {
      this.grabbed = { ...this.grabbed, givenUp: true };
      return 'elements';
    }
    this.line = 'givenUp';
    return 'line';
  }

  /**
   * {@link DOUBLE_CLICK_TIME} has passed since the last click that was returned. Returns that click,
   * unless a press holds: then its release does.
   */
  timeOver(): SettledClick | undefined {
    this.over = true;
    return this.settle();
  }

  /** Whether the second half of this click may still come. */
  awaits(click: SelectingClick): boolean {
    return this.awaited === click;
  }

  /** Whether the pointer is too far from the awaited click for a second one there. */
  leavesClick(to: WindowPoint): boolean {
    return !!this.awaited && isFar(this.awaited.at, to);
  }

  private click(): SelectingClick | undefined {
    const id = this.selected;
    if (id === undefined || this.last.down) return undefined;
    this.selected = undefined;
    if (this.last.dragged) return undefined;
    this.over = false;
    this.awaited = { id, at: this.last.at };
    return this.awaited;
  }

  private settle(): SettledClick | undefined {
    if (!this.awaited || !this.over || this.last.down) return undefined;
    const { id } = this.awaited;
    this.awaited = undefined;
    return { id, dragged: this.last.dragged };
  }
}

/** Whether a press that began at `from` is a drag once it is at `to`. */
export function isFar(from: WindowPoint, to: WindowPoint): boolean {
  return Math.hypot(to.x - from.x, to.y - from.y) > CLICK_SLOP;
}
