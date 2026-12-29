import { PRINT_PAGE_ID, type PrintPage } from '../host/host';

/** Room around the diagram on the paper. */
const PAGE_MARGIN = '10mm';

/**
 * The page that shows one drawing alone: an SVG as large as the paper takes it, without being
 * stretched, and one sheet however long the diagram is. A drawing wider than high asks for the paper
 * across, any other for upright; the size of the paper stays the one of the dialog. The page holds
 * only in print.
 */
export function printPage(svg: string): PrintPage {
  const size = /<svg\b[^>]*?\swidth="([\d.]+)"\s+height="([\d.]+)"/.exec(svg);
  const turned = size && (Number(size[1]) > Number(size[2]) ? 'landscape' : 'portrait');
  const page = `#${PRINT_PAGE_ID}`;
  const css = `@page { ${turned ? `size: ${turned}; ` : ''}margin: ${PAGE_MARGIN}; }
@media screen { ${page} { display: none; } }
@media print {
  :root { color-scheme: light !important; }
  html, body {
    display: block !important;
    width: 100% !important;
    height: 100% !important;
    min-width: 0 !important;
    min-height: 0 !important;
    margin: 0 !important;
    padding: 0 !important;
    overflow: hidden !important;
    background: none !important;
  }
  body > :not(${page}) { display: none !important; }
  ${page} { width: 100%; height: 100%; overflow: hidden; }
  ${page} > svg { display: block; width: 100%; height: 100%; }
}`;
  return { svg, css };
}
