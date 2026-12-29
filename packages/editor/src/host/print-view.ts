import { PRINT_PAGE_ID, type PrintPage } from './host';

/**
 * What the hosts of a web view share of `Host.print`: puts the page into the document, where it shows
 * only in print, and lets `open` show the print dialog. It stays until the printing has ended, as a
 * dialog of the system may read it after `open` has returned, at the latest until the next one; a
 * dialog that could not be opened leaves nothing behind.
 */
export async function printInDocument(
  target: Document,
  { svg, css }: PrintPage,
  open: () => void | Promise<void>,
): Promise<void> {
  target.getElementById(PRINT_PAGE_ID)?.remove();
  const page = target.createElement('div');
  page.id = PRINT_PAGE_ID;
  const drawing = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement;
  const style = target.createElement('style');
  style.textContent = css;
  // The style is inside, so that it goes with the page, and last, so that the drawing is first.
  page.append(target.importNode(drawing, true), style);
  target.body.append(page);
  target.defaultView?.addEventListener('afterprint', () => page.remove(), { once: true });
  try {
    await open();
  } catch (error) {
    page.remove();
    throw error;
  }
}
