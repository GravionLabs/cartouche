import { describe, expect, it } from 'vitest';
import { MARGIN, svgDocument } from './document';
import { THEMES } from './theme';

describe('svgDocument', () => {
  it('frames the parts with the margin, a title and a description', () => {
    const svg = svgDocument(
      { name: 'A & B', alternative: '<two>', idPrefix: 'x-' },
      { x: 0, y: 0, width: 10, height: 20 },
      THEMES.light,
      '',
      ['<g/>'],
    );
    expect(svg).toContain(`viewBox="${-MARGIN} ${-MARGIN} 58 68"`);
    expect(svg).toContain('<title id="x-title">A &amp; B</title>');
    expect(svg).toContain('<desc id="x-desc">&lt;two&gt;</desc>');
    expect(svg.endsWith('<g/>\n</svg>\n')).toBe(true);
  });

  it('leaves only the background out when the head asks for none', () => {
    const draw = (background?: 'none') =>
      svgDocument(
        { name: 'n', alternative: 'a', idPrefix: '', background },
        { x: 0, y: 0, width: 10, height: 20 },
        THEMES.dark,
        '',
        ['<g/>'],
      );
    const canvas = `<rect x="${-MARGIN}" y="${-MARGIN}" width="58" height="68" fill="${THEMES.dark.background}"/>\n`;

    expect(draw()).toContain(canvas);
    expect(draw('none')).toBe(draw().replace(canvas, ''));
  });
});
