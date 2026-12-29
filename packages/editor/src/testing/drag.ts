/**
 * A drag with the mouse, through the events f-flow listens to.
 *
 * f-flow takes a press within 8 px of the end of a line as one on that end, wherever its target
 * is. jsdom gives every element the size zero, so the ends lie around (0, 0), and the start of a
 * line that a drag has moved stays off by that drag until the line is drawn again. The press is
 * far from all of that, so that it does not matter when f-flow draws.
 */
export async function dragWithMouse(target: Element, by: { x: number; y: number }): Promise<void> {
  const from = 500;
  const fire = (on: EventTarget, type: string, x: number, y: number) =>
    on.dispatchEvent(
      new MouseEvent(type, {
        bubbles: true,
        cancelable: true,
        buttons: 1,
        clientX: x,
        clientY: y,
      }),
    );
  fire(target, 'pointerdown', from, from);
  fire(target, 'mousedown', from, from);
  await new Promise((resolve) => setTimeout(resolve, 20));
  // The first move past the threshold starts the drag, the next one drags.
  fire(document, 'mousemove', from + 10, from + 10);
  fire(document, 'mousemove', from + by.x, from + by.y);
  fire(document, 'pointerup', from + by.x, from + by.y);
}
