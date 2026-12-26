import { describe, expect, it } from 'vitest';
import { c4PartPath, c4Shape } from './shape';

const box = { x: 10, y: 20, width: 100, height: 60 };
const roles = (...args: Parameters<typeof c4Shape>) => c4Shape(...args).map(({ role }) => role);

describe('c4Shape', () => {
  it('gives the outline, what tells a look apart and a second outline for an external one', () => {
    expect(roles('system', box, false)).toEqual(['body']);
    expect(roles('system', box, true)).toEqual(['body', 'second']);
    expect(roles('database', box, false)).toEqual(['body', 'line']);
    expect(roles('queue', box, false)).toEqual(['body', 'line']);
    expect(roles('application', box, false)).toEqual(['body', 'line', 'dot', 'dot', 'dot']);
    expect(roles('person', box, false)).toEqual(['body', 'line', 'line']);
  });

  it('writes a rectangle with round corners and a circle as paths', () => {
    expect(c4PartPath(c4Shape('system', box, false)[0]!)).toBe(
      'M14 20H106A4 4 0 0 1 110 24V76A4 4 0 0 1 106 80H14A4 4 0 0 1 10 76V24A4 4 0 0 1 14 20Z',
    );
    expect(c4PartPath({ role: 'dot', type: 'circle', cx: 5, cy: 6, r: 2 })).toBe(
      'M3 6A2 2 0 1 0 7 6A2 2 0 1 0 3 6Z',
    );
  });
});
