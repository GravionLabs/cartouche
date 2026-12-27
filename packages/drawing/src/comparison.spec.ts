import { describe, expect, it } from 'vitest';
import { changeSummary, legend, MARK_COLORS, middle, outline, THEMES } from './index';

describe('the marks of a comparison', () => {
  it('says the changes and the moved positions in words', () => {
    expect(
      changeSummary({
        changes: [{ change: 'added', element: 'class', name: 'Invoice' }],
        positionsChanged: 2,
      }),
    ).toBe('1 change: added class "Invoice". 2 positions changed.');
  });

  it('dashes the border of what was removed only', () => {
    const rect = { x: 0, y: 0, width: 10, height: 10 };
    expect(outline('removed', rect, 2, MARK_COLORS.light)).toContain('stroke-dasharray');
    expect(outline('added', rect, 2, MARK_COLORS.light)).not.toContain('stroke-dasharray');
  });

  it('names every mark in the legend, below the view', () => {
    const view = { x: 0, y: 0, width: 100, height: 50 };
    const { svg, box } = legend(view, THEMES.light, MARK_COLORS.light);
    expect(svg).toMatch(/added.*removed.*changed/);
    expect(box.y).toBeGreaterThan(view.height);
  });

  it('finds the point half way along a line', () => {
    const points = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 30 },
    ];
    expect(middle(points)).toEqual({ x: 10, y: 10 });
  });
});
