import { describe, expect, it } from 'vitest';
import { svgDocument } from './document';
import { followColorScheme, lightDarkOf } from './light-dark';
import { THEMES } from './theme';

const { ink, paper } = lightDarkOf(
  { ink: '#111111', paper: '#ffffff' },
  { ink: '#eeeeee', paper: '#000000' },
);

describe('followColorScheme', () => {
  it('leaves the light colors in the attributes and sets the dark ones by class', () => {
    expect(followColorScheme(`<rect fill="${paper}" stroke="${ink}"/>`, '')).toBe(
      '<style>@media (prefers-color-scheme:dark){' +
        '.fill-ffffff-000000{fill:#000000}.stroke-111111-eeeeee{stroke:#eeeeee}}</style>\n' +
        '<rect fill="#ffffff" stroke="#111111" class="fill-ffffff-000000 stroke-111111-eeeeee"/>',
    );
  });

  it('writes the rule of a color once and keeps the class an element has', () => {
    expect(
      followColorScheme(`<g class="a" fill="${ink}"><path fill="${ink}"></path></g>`, ''),
    ).toBe(
      '<style>@media (prefers-color-scheme:dark){.fill-111111-eeeeee{fill:#eeeeee}}</style>\n' +
        '<g class="fill-111111-eeeeee a" fill="#111111">' +
        '<path fill="#111111" class="fill-111111-eeeeee"></path></g>',
    );
  });

  it('leaves a color of the file alone, also one that equals a light color', () => {
    const own = '<path fill="#ffffff" stroke="none"/>';

    expect(followColorScheme(`${own}<path fill="${paper}"/>`, '')).toContain(own);
  });

  it('leaves a text alone that is written like such a color', () => {
    const text = `<text>fill=&quot;${ink}&quot; light-dark(#111111, #eeeeee)</text>`;

    expect(followColorScheme(text, '')).toContain(text);
  });

  it('takes linear time on a tag with many such colors that does not end', () => {
    const open = `<${'"light-dark('.repeat(40_000)}`;
    const started = Date.now();

    const svg = followColorScheme(open, '');

    expect(Date.now() - started).toBeLessThan(1000);
    expect(svg.endsWith(open)).toBe(true);
  });

  it.each([
    ['d1-', 'd1-'],
    ['1-', '_31_-'],
    ['-a', '_2d_a'],
    ['a b.c_', 'a_20_b_2e_c_5f_'],
    ['😀', '_1f600_'],
  ])('starts the classes with the prefix %j, as a name CSS can take', (idPrefix, start) => {
    const svg = followColorScheme(`<path fill="${ink}"/>`, idPrefix);

    expect(svg).toContain(`{.${start}fill-111111-eeeeee{`);
    expect(svg).toContain(`class="${start}fill-111111-eeeeee"`);
  });
});

describe('svgDocument with the theme auto', () => {
  const draw = (theme: keyof typeof THEMES) =>
    svgDocument(
      { name: 'n', alternative: 'a', idPrefix: 'x-' },
      { x: 0, y: 0, width: 10, height: 20 },
      THEMES[theme],
      `<marker id="x-m"><path fill="${THEMES[theme].card}"/></marker>`,
      [`<path stroke="${THEMES[theme].muted}"/>`],
    );

  it('has a style, and is without it and its classes the light drawing', () => {
    const plain = draw('auto')
      .replace(/<style>.*<\/style>\n/, '')
      .replaceAll(/ class="[^"]*"/g, '');

    expect(draw('auto')).toContain('.x-stroke-67676c-98989f{stroke:#98989f}');
    expect(plain).toBe(draw('light'));
  });

  it('has no style in light and dark', () => {
    expect(draw('light') + draw('dark')).not.toContain('style');
  });
});
