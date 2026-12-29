// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

// The package has no DOM types; this is what the tests read of the one of jsdom.
interface Element {
  readonly id: string;
  innerHTML: string;
  setAttribute(name: string, value: string): void;
  removeAttribute(name: string): void;
}
declare const document: {
  readonly documentElement: Element;
  readonly head: Element;
  readonly body: Element;
  querySelectorAll(selector: string): Iterable<Element>;
};
declare function getComputedStyle(element: Element): {
  readonly display: string;
  readonly marginTop: string;
};

const css = readFileSync(join(import.meta.dirname, 'diagram.css'), 'utf8');

describe('the stylesheet', () => {
  afterEach(() => {
    for (const name of ['data-theme', 'class']) document.documentElement.removeAttribute(name);
  });

  it.each([
    ['light', 'with an empty data-theme', 'data-theme', ''],
    ['light', 'with data-theme="light"', 'data-theme', 'light'],
    ['dark', 'with data-theme="dark"', 'data-theme', 'dark'],
    ['dark', 'with the class dark', 'class', 'dark'],
  ] as const)('shows only the %s picture %s', (shown, _, name, value) => {
    document.documentElement.setAttribute(name, value);
    document.head.innerHTML = `<style>${css}</style>`;
    document.body.innerHTML =
      '<span class="cartouche-diagram"><img id="light" class="cartouche-diagram-light"><img id="dark" class="cartouche-diagram-dark"></span>';

    const visible = [...document.querySelectorAll('img')].filter(
      (image) => getComputedStyle(image).display !== 'none',
    );
    expect(visible.map(({ id }) => id)).toEqual([shown]);
  });

  it('keeps the dark picture level with the light one on a page that spaces neighbours', () => {
    // As Starlight does between elements of its content.
    document.head.innerHTML = `<style>img + img { margin-top: 16px }</style><style>${css}</style>`;
    document.body.innerHTML =
      '<span class="cartouche-diagram"><img class="cartouche-diagram-light"><img class="cartouche-diagram-dark"></span>';

    const margins = [...document.querySelectorAll('img')].map((i) => getComputedStyle(i).marginTop);
    expect(margins).toEqual(['0px', '0px']);
  });
});
