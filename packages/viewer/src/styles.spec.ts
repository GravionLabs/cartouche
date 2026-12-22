import { THEMES } from '@gravionlabs/cartouche-uml';
import { describe, expect, it } from 'vitest';
import { markTones } from './styles';

describe('markTones', () => {
  it('names the theme colors and leaves other colors', () => {
    const { card, muted } = THEMES.dark;
    expect(markTones(`<path fill="${card}" stroke="${muted}"/><path fill="#ff0000"/>`)).toBe(
      `<path fill="${card}" data-fill="card" stroke="${muted}" data-stroke="muted"/><path fill="#ff0000"/>`,
    );
  });

  it('relies on the dark colors being different from each other', () => {
    const colors = Object.values(THEMES.dark);
    expect(new Set(colors).size).toBe(colors.length);
  });
});
