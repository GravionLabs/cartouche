import type { FConnectionComponent, FFlowComponent } from '@foblex/flow';

/**
 * f-flow drags an end of a line only from within 8 px of the center of its handle, however large
 * the handle is. A press on the handle of a selected line counts anywhere on it: until the press
 * ends, f-flow finds the center where the pointer is. It reads it at `mousedown` or `touchstart`,
 * which follow at once.
 */
export class LineHandlePress {
  private restore: (() => void) | undefined;

  constructor(
    private readonly lines: () => readonly FConnectionComponent[],
    private readonly flow: () => FFlowComponent,
  ) {}

  press(event: PointerEvent): void {
    this.release();
    for (const line of this.lines()) {
      if (!line.isSelected()) continue;
      const handle = [line.fDragHandleStart(), line.fDragHandleEnd()].find(
        (end) => end?.hostElement === event.target,
      );
      if (!handle) continue;
      const center = handle.point;
      const pressed = this.flow().getPositionInFlow({ x: event.clientX, y: event.clientY });
      const lent = { x: pressed.x, y: pressed.y };
      handle.point = lent;
      this.restore = () => {
        // A line drawn anew in the meantime has set its own.
        if (handle.point === lent) handle.point = center;
        this.restore = undefined;
      };
      return;
    }
  }

  /** The press is over: the center of the handle is put back. */
  release(): void {
    this.restore?.();
  }
}
