import { type SvgTheme, THEMES } from '@gravionlabs/cartouche-uml';
import { describe, expect, it } from 'vitest';
import { markTones, STYLES } from './styles';

describe('markTones', () => {
  const drawing = (theme: SvgTheme, own: string) =>
    `<path fill="${theme.card}" stroke="${theme.muted}"/><path fill="${own}"/>`;

  it('names the theme colors and leaves other colors', () => {
    const { card, muted } = THEMES.dark;
    expect(markTones(drawing(THEMES.dark, '#ff0000'), drawing(THEMES.light, '#ff0000'))).toBe(
      `<path fill="${card}" data-fill="card" stroke="${muted}" data-stroke="muted"/><path fill="#ff0000"/>`,
    );
  });

  it.each(Object.entries(THEMES.dark))(
    'leaves a color of the file that equals the dark %s color',
    (_, own) => {
      const marked = markTones(drawing(THEMES.dark, own), drawing(THEMES.light, own));
      expect(marked).toContain(`<path fill="${own}"/>`);
    },
  );

  it('relies on the colors being different from each other and between the themes', () => {
    const colors = Object.values(THEMES.dark);
    expect(new Set(colors).size).toBe(colors.length);
    for (const [tone, color] of Object.entries(THEMES.light))
      expect(color).not.toBe(THEMES.dark[tone as keyof SvgTheme]);
  });
});

describe('STYLES', () => {
  it.each([
    'direction: ltr',
    'letter-spacing: normal',
    'word-spacing: normal',
    'text-transform: none',
    'font-style: normal',
    'font-weight: 400',
    'line-height: normal',
  ])('does not take over from the page: %s', (declaration) => {
    // On an element of the shadow root, which no rule of the page for the host can override.
    const viewport = /\n\.viewport \{([^}]*)\}/.exec(STYLES)![1];
    expect(viewport).toContain(`${declaration};`);
  });
});
