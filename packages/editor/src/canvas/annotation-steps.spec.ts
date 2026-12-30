import type { Rect } from '@gravionlabs/cartouche-format';
import { annotationStep, type ArrowKey, type Steps, stepToAnnotation } from './annotation-steps';
import type { CanvasConnection } from './canvas-model';

const rect = (x: number, y: number, width = 100, height = 50): Rect => ({ x, y, width, height });

// `above`, then the frame around `top` and `low` (one over the other), and a note right of `top`.
const PLACES = new Map([
  ['above', rect(0, -200)],
  ['top', rect(0, 0)],
  ['low', rect(0, 100)],
]);
const box = (id: string, { x, y, width, height }: Rect) => ({
  id,
  label: id,
  accent: '',
  position: { x, y },
  size: { width, height },
});
const STEPS: Steps = {
  nodes: [...PLACES].map(([id, { x, y }]) => ({ id, position: { x, y } })),
  connections: [],
  places: PLACES,
  annotations: {
    frames: [
      {
        ...box('frame', rect(-10, -28, 120, 188)),
        name: { text: 'Phase', x: 10, y: 5, width: 40, height: 18 },
        around: ['top'],
      },
    ],
    notes: [{ ...box('note', rect(200, 0, 80, 30)), text: 'Because' }],
  },
};
const line = (more: Partial<CanvasConnection> = {}): Steps => ({
  ...STEPS,
  connections: [{ id: 'line', sourceId: 'above', targetId: 'top', ...more }],
});

describe('annotationStep', () => {
  it.each<[string, ArrowKey, string | undefined]>([
    ['above', 'ArrowDown', 'frame'],
    ['frame', 'ArrowDown', 'top'],
    ['frame', 'ArrowUp', 'above'],
    ['top', 'ArrowUp', 'frame'],
    // From node to node, and to a note, f-flow goes by itself.
    ['top', 'ArrowDown', undefined],
    ['top', 'ArrowRight', undefined],
    ['note', 'ArrowLeft', 'top'],
    // Nothing lies there.
    ['note', 'ArrowRight', 'note'],
    ['gone', 'ArrowUp', undefined],
  ])('goes from %s with %s to %s', (from, key, to) => {
    expect(annotationStep(from, key, STEPS)).toBe(to);
  });

  it('stops at a line before a frame, unless the line cannot be selected', () => {
    // Its middle is at y = -75, before the name of the frame.
    expect(annotationStep('above', 'ArrowDown', line())).toBeUndefined();
    expect(annotationStep('frame', 'ArrowUp', line())).toBe('line');
    expect(annotationStep('above', 'ArrowDown', line({ unselectable: true }))).toBe('frame');
  });

  it('takes the upper border of a frame without a name', () => {
    const { frames, notes } = STEPS.annotations;
    const annotations = { notes, frames: frames.map((frame) => ({ ...frame, name: undefined })) };

    expect(annotationStep('top', 'ArrowUp', { ...STEPS, annotations })).toBe('frame');
  });
});

describe('stepToAnnotation', () => {
  it.each<[ArrowKey, string | undefined]>([
    ['ArrowRight', 'note'],
    ['ArrowUp', 'frame'],
    ['ArrowDown', undefined],
  ])('goes with %s only to notes and frames', (key, to) => {
    expect(stepToAnnotation('low', key, STEPS)).toBe(to);
  });
});
