import type { FConnectionComponent, FFlowComponent } from '@foblex/flow';
import { describe, expect, it } from 'vitest';
import { LineHandlePress } from './line-handle-press';

function setup(selected = true) {
  const target = new EventTarget();
  const center = { x: 1, y: 2 };
  const handle = { hostElement: target, point: center };
  const line = {
    isSelected: () => selected,
    fDragHandleStart: () => undefined,
    fDragHandleEnd: () => handle,
  } as unknown as FConnectionComponent;
  const flow = {
    getPositionInFlow: ({ x, y }: { x: number; y: number }) => ({ x: x * 2, y: y * 2 }),
  } as unknown as FFlowComponent;
  const press = new LineHandlePress(
    () => [line],
    () => flow,
  );
  const pressOn = (on: EventTarget) =>
    press.press({ target: on, clientX: 10, clientY: 20 } as unknown as PointerEvent);
  return { press, pressOn, target, handle, center };
}

describe('LineHandlePress', () => {
  it('puts the center where the pointer is until the release', () => {
    const { press, pressOn, target, handle, center } = setup();
    pressOn(target);
    expect(handle.point).toEqual({ x: 20, y: 40 });
    press.release();
    expect(handle.point).toBe(center);
  });

  it('leaves a handle alone of a line that is not selected, or pressed elsewhere', () => {
    const unselected = setup(false);
    unselected.pressOn(unselected.target);
    expect(unselected.handle.point).toBe(unselected.center);
    const elsewhere = setup();
    elsewhere.pressOn(new EventTarget());
    expect(elsewhere.handle.point).toBe(elsewhere.center);
  });

  it('keeps the point of a line drawn anew during the press', () => {
    const { press, pressOn, target, handle } = setup();
    pressOn(target);
    const drawn = { x: 5, y: 6 };
    handle.point = drawn;
    press.release();
    expect(handle.point).toBe(drawn);
  });
});
