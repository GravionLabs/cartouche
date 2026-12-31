// The section "Viewer" of the README of the published package names everything a page may use of the
// element, which docs/guide/stability.md promises.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CartoucheDiagramElement, defineCartoucheDiagram } from './element';

defineCartoucheDiagram();

// Vitest runs in the folder of the package.
const readme = readFileSync(join('..', 'cartouche', 'README.md'), 'utf8');
const source = readFileSync(join('src', 'element.ts'), 'utf8');

const viewer = /^## Viewer\n([\s\S]*?)(?=^## )/m.exec(readme)![1]!;

/** The names in the first column of the table below `### <title>`. */
function documented(title: string): string[] {
  const section = new RegExp(`^### ${title}\\n([\\s\\S]*?)(?=^### |(?![\\s\\S]))`, 'm').exec(
    viewer,
  );
  return [...(section?.[1] ?? '').matchAll(/^\| `([^`]+)` \|/gm)].map((row) => row[1]!).sort();
}

const unique = (names: Iterable<string>) => [...new Set(names)].sort();
const found = (text: string, pattern: RegExp) => [...text.matchAll(pattern)].map((m) => m[1]!);

const shadowRoot = () => document.createElement('cartouche-diagram').shadowRoot!;

/** What the class adds to an element, without what the browser calls. */
const members = Object.entries(
  Object.getOwnPropertyDescriptors(CartoucheDiagramElement.prototype),
).filter(([name]) => !/^constructor$|Callback$/.test(name));

describe('the README on the viewer', () => {
  it('names every attribute and property of the element', () => {
    const accessors = members.filter(([, member]) => 'get' in member).map(([name]) => name);
    // A declared field, such as `fetcher`, is not on the prototype.
    const declared = found(source, /^ {2}declare (?:readonly )?(\w+)/gm);

    expect(documented('Attributes and properties')).toEqual(
      unique([...CartoucheDiagramElement.observedAttributes, ...accessors, ...declared]),
    );
  });

  it('names every method', () => {
    const methods = members.filter(([, member]) => !('get' in member)).map(([name]) => `${name}()`);

    expect(documented('Methods')).toEqual(unique(methods));
  });

  it('names every event', () => {
    // Every event goes through `#emit`, which takes these types only.
    const types = /#emit<T>\(type: ([^,]+),/.exec(source)![1]!;

    expect(documented('Events')).toEqual(unique(found(types, /'(\w+)'/g)));
  });

  it('names every CSS property', () => {
    const style = shadowRoot().querySelector('style')!.textContent!;

    expect(documented('CSS properties')).toEqual(
      unique(found(style, /var\((--cartouche-[\w-]+)/g)),
    );
  });

  it('names every part', () => {
    const names = [...shadowRoot().querySelectorAll('[part]')].flatMap((element) =>
      element.getAttribute('part')!.split(' '),
    );

    expect(documented('Parts')).toEqual(unique(names));
  });
});
