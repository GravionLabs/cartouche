import { Gesture, type WindowPoint } from './gesture';

const LEFT = 0;
const RIGHT = 2;
const START: WindowPoint = { x: 100, y: 100 };
const NEAR: WindowPoint = { x: 104, y: 100 };
const FAR: WindowPoint = { x: 150, y: 120 };

describe('Gesture', () => {
  let gesture: Gesture;

  beforeEach(() => {
    gesture = new Gesture();
  });

  /** A press on the element `a`, which takes `b` along. */
  function pressElement(at = START): void {
    gesture.press(at, LEFT, false);
    gesture.grab('a', ['a', 'b']);
  }

  function pressLine(): void {
    gesture.press(START, LEFT, true);
    gesture.grab('a', ['a']);
  }

  /** A click that selects `a`, as it is reported while the press holds. */
  function clickElement() {
    pressElement();
    gesture.select('a');
    return gesture.release(START, false);
  }

  describe('a click', () => {
    it('may move a little', () => {
      pressElement();
      gesture.select('a');

      expect(gesture.move(NEAR)).toBe(false);
      expect(gesture.release(NEAR, false)?.click).toEqual({ id: 'a', at: START });
      expect(gesture.draggedElements).toBeUndefined();
    });

    it('is also one when its selection is reported after the release', () => {
      pressElement();

      expect(gesture.release(START, false)?.click).toBeUndefined();
      expect(gesture.select('a')).toEqual({ id: 'a', at: START });
    });

    it('is not said again at the end of a press that selects nothing', () => {
      clickElement();
      pressElement();

      expect(gesture.release(START, false)?.click).toBeUndefined();
    });

    it('settles when the time for a second one is over', () => {
      const click = clickElement()!.click!;
      expect(gesture.awaits(click)).toBe(true);

      expect(gesture.timeOver()).toEqual({ id: 'a', dragged: false });
      expect(gesture.awaits(click)).toBe(false);
      expect(gesture.timeOver()).toBeUndefined();
    });

    it('is left by a pointer that goes farther than a click may', () => {
      expect(gesture.leavesClick(FAR)).toBe(false);
      clickElement();

      expect(gesture.leavesClick(NEAR)).toBe(false);
      expect(gesture.leavesClick(FAR)).toBe(true);
    });
  });

  describe('the second click of a double click', () => {
    it('makes one with the first, and holds back what follows the first until it ends', () => {
      clickElement();
      pressElement();

      expect(gesture.timeOver()).toBeUndefined();
      expect(gesture.release(START, false)?.settled).toEqual({ id: 'a', dragged: false });
      expect(gesture.doubleClicked).toBe(true);
    });

    it('leaves the first waiting when it ends in time', () => {
      const click = clickElement()!.click!;
      pressElement();

      expect(gesture.release(START, false)?.settled).toBeUndefined();
      expect(gesture.awaits(click)).toBe(true);
    });

    it('takes the place of the first when it selects another element', () => {
      const first = clickElement()!.click!;
      pressElement();
      gesture.timeOver();
      gesture.select('b');
      const release = gesture.release(START, false)!;

      expect(release).toEqual({ click: { id: 'b', at: START }, settled: undefined });
      expect(gesture.awaits(first)).toBe(false);
      expect(gesture.awaits(release.click!)).toBe(true);
    });

    it('makes none when it becomes a drag, nor does the click after that drag', () => {
      clickElement();
      pressElement();
      gesture.timeOver();

      expect(gesture.release(FAR, false)?.settled).toEqual({ id: 'a', dragged: true });
      expect(gesture.doubleClicked).toBe(false);
      clickElement();
      expect(gesture.doubleClicked).toBe(false);
      clickElement();
      expect(gesture.doubleClicked).toBe(true);
    });
  });

  describe('a drag', () => {
    it('stays one when it ends where it began', () => {
      pressElement();
      gesture.select('a');

      expect(gesture.move(FAR)).toBe(true);
      expect(gesture.move(START)).toBe(true);
      expect(gesture.release(START, false)).toEqual({ click: undefined, settled: undefined });
      expect(gesture.draggedElements).toMatchObject({
        pressed: 'a',
        ids: ['a', 'b'],
        givenUp: false,
      });
    });

    it('is one by its release alone, with Alt as it is then', () => {
      pressElement();
      gesture.release(FAR, true);

      expect(gesture.draggedElements).toMatchObject({ pressed: 'a', alt: true });
    });

    it('takes no element along from a dot or from the empty canvas', () => {
      pressLine();
      gesture.move(FAR);
      expect(gesture.draggedElements).toBeUndefined();

      gesture.press(START, LEFT, false);
      expect(gesture.move(FAR)).toBe(true);
      expect(gesture.draggedElements).toBeUndefined();
    });

    it('needs a press that holds', () => {
      expect(gesture.move(FAR)).toBe(false);
      expect(gesture.release(FAR, false)).toBeUndefined();
      clickElement();
      expect(gesture.move(FAR)).toBe(false);
    });
  });

  describe('Escape', () => {
    it('gives up the drag of elements once', () => {
      pressElement();
      gesture.move(FAR);

      expect(gesture.escape()).toBe('elements');
      expect(gesture.draggedElements?.givenUp).toBe(true);
      expect(gesture.escape()).toBe('nothing');

      // What ends the drag keeps it given up, and the next Escape is for others.
      gesture.release(FAR, false);
      expect(gesture.draggedElements?.givenUp).toBe(true);
      expect(gesture.escape()).toBeUndefined();
    });

    it('gives up a line once, until the next press', () => {
      pressLine();
      gesture.move(FAR);
      expect(gesture.lineGivenUp).toBe(false);

      expect(gesture.escape()).toBe('line');
      expect(gesture.pressedAt).toEqual(START);
      expect(gesture.escape()).toBe('nothing');

      gesture.release(START, false);
      expect(gesture.lineGivenUp).toBe(true);
      expect(gesture.escape()).toBeUndefined();
      pressLine();
      expect(gesture.lineGivenUp).toBe(false);
    });

    it('is not for a press that has not moved, nor for a drag of the view', () => {
      pressElement();
      expect(gesture.escape()).toBeUndefined();

      gesture.press(START, LEFT, false);
      gesture.move(FAR);
      expect(gesture.escape()).toBeUndefined();
    });
  });

  describe('a line', () => {
    it('is let go at the release of a drag, until the next press', () => {
      pressLine();
      gesture.move(FAR);
      expect(gesture.lineLetGo).toBe(false);

      gesture.release(FAR, false);
      expect(gesture.lineLetGo).toBe(true);
      pressLine();
      expect(gesture.lineLetGo).toBe(false);
    });

    it('is none after a click on the dot, when given up, or for the drag of an element', () => {
      pressLine();
      gesture.release(NEAR, false);
      expect(gesture.lineLetGo).toBe(false);

      pressLine();
      gesture.move(FAR);
      gesture.escape();
      gesture.release(FAR, false);
      expect(gesture.lineLetGo).toBe(false);

      pressElement();
      gesture.release(FAR, false);
      expect(gesture.lineLetGo).toBe(false);
    });
  });

  describe('a right press', () => {
    it('neither drags nor clicks, but is no key', () => {
      gesture.key('x', false);
      gesture.press(START, RIGHT, false);

      expect(gesture.byKeyboard).toBe(false);
      expect(gesture.move(FAR)).toBe(false);
      expect(gesture.release(FAR, false)).toBeUndefined();
    });

    it('leaves the press before it as it was', () => {
      pressElement();
      gesture.release(FAR, false);
      gesture.press(START, RIGHT, false);

      expect(gesture.draggedElements?.pressed).toBe('a');
      expect(gesture.doubleClicked).toBe(false);
    });
  });

  describe('a key', () => {
    it.each([
      ['a modifier', 'Control', false],
      ['a repeating modifier', 'Shift', true],
      ['a repeating key', 'x', true],
    ])('that is %s leaves the input to the pointer that is down', (_, key, repeat) => {
      pressElement();
      gesture.key(key, repeat);

      expect(gesture.byKeyboard).toBe(false);
    });

    it('that is pressed anew is the last input, until the pointer is', () => {
      gesture.key('x', false);
      expect(gesture.byKeyboard).toBe(true);

      pressElement();
      expect(gesture.byKeyboard).toBe(false);
    });

    it('counts unless it is a modifier', () => {
      expect(gesture.key('Alt', false)).toBe(false);
      expect(gesture.key('x', true)).toBe(true);
    });

    it('that is held does not end a drag', () => {
      pressElement();
      gesture.move(FAR);
      gesture.key('x', true);

      expect(gesture.draggedElements?.pressed).toBe('a');
    });

    it('after a drag moves on its own, a modifier does not', () => {
      pressElement();
      gesture.release(FAR, false);

      gesture.key('Shift', false);
      expect(gesture.draggedElements?.pressed).toBe('a');
      gesture.key('ArrowDown', false);
      expect(gesture.draggedElements).toBeUndefined();
    });

    it('after a line that was given up may draw one', () => {
      pressLine();
      gesture.move(FAR);
      gesture.escape();
      gesture.release(START, false);

      gesture.key('c', false);
      expect(gesture.lineGivenUp).toBe(false);
    });
  });
});
