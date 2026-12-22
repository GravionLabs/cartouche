import { describe, expect, it } from 'vitest';
import {
  DIRECTIONS,
  NODE_COLORS,
  SEVERITIES,
  SPACINGS,
  SPACING_GAPS,
  isHorizontal,
  isNodeColor,
  isReversed,
} from '@gravionlabs/cartouche-format';

describe('isNodeColor', () => {
  it('accepts the palette and #rrggbb', () => {
    for (const color of [...NODE_COLORS, '#00fF9a']) expect(isNodeColor(color)).toBe(true);
  });

  it.each(['black', '#fff', '#12345g', 'Red', '', 3, undefined])('refuses %j', (value) => {
    expect(isNodeColor(value)).toBe(false);
  });
});

describe('directions and spacing', () => {
  it('tell which way a direction runs', () => {
    expect(DIRECTIONS.filter(isHorizontal)).toEqual(['left-right', 'right-left']);
    expect(DIRECTIONS.filter(isReversed)).toEqual(['bottom-top', 'right-left']);
  });

  it('grow from compact to spacious', () => {
    const gaps = SPACINGS.map((spacing) => SPACING_GAPS[spacing].node);
    expect(gaps).toEqual([...gaps].sort((a, b) => a - b));
  });

  it('list severities from the worst', () => {
    expect(SEVERITIES).toEqual(['error', 'warning', 'info']);
  });
});
