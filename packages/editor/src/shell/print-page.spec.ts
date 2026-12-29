import { printPage } from './print-page';

const drawing = (width: number, height: number) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"/>`;

describe('the page that prints a drawing', () => {
  it.each([
    [800, 300, '@page { size: landscape; margin: 10mm; }'],
    [300, 4000.5, '@page { size: portrait; margin: 10mm; }'],
    [500, 500, '@page { size: portrait; margin: 10mm; }'],
  ])('turns the paper as a drawing of %i by %i asks', (width, height, rule) => {
    expect(printPage(drawing(width, height)).css.split('\n')[0]).toBe(rule);
  });

  it('leaves the paper to the dialog for a drawing that says no size', () => {
    expect(printPage('<svg/>').css.split('\n')[0]).toBe('@page { margin: 10mm; }');
  });

  it('keeps the drawing as it is and fits it on one sheet, alone', () => {
    const svg = drawing(200, 90000);

    const page = printPage(svg);

    expect(page.svg).toBe(svg);
    expect(page.css).toContain('body > :not(#cx-print-page) { display: none !important; }');
    expect(page.css).toContain(
      '#cx-print-page > svg { display: block; width: 100%; height: 100%; }',
    );
    expect(page.css).toContain('overflow: hidden !important;');
  });
});
