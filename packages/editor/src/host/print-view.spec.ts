import { printInDocument } from './print-view';

const page = (name: string) => ({
  svg: `<svg xmlns="http://www.w3.org/2000/svg"><title>${name}</title></svg>`,
  css: '@page { margin: 0; }',
});
const shown = () => [...document.querySelectorAll('#cx-print-page')];

describe('printing a page of the document', () => {
  afterEach(() => document.body.replaceChildren());

  it('has the drawing and its style in the document when the dialog opens', async () => {
    let seen: (string | null | undefined)[] = [];

    await printInDocument(document, page('a'), () => {
      seen = shown().flatMap((one) => [
        one.querySelector('svg title')?.textContent,
        one.querySelector('style')?.textContent,
      ]);
    });

    expect(seen).toEqual(['a', '@page { margin: 0; }']);
  });

  it('keeps the page until the printing has ended', async () => {
    await printInDocument(document, page('a'), async () => {});
    expect(shown()).toHaveLength(1);

    window.dispatchEvent(new Event('afterprint'));

    expect(shown()).toHaveLength(0);
  });

  it('replaces the page of the printing before', async () => {
    await printInDocument(document, page('a'), () => {});
    await printInDocument(document, page('b'), () => {});

    expect(shown().map((one) => one.querySelector('title')?.textContent)).toEqual(['b']);
  });

  it('leaves nothing behind when the dialog cannot be opened', async () => {
    const failed = printInDocument(document, page('a'), () => Promise.reject(new Error('no')));

    await expect(failed).rejects.toThrow('no');
    expect(shown()).toHaveLength(0);
  });
});
