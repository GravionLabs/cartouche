// Every file of `samples/`, which the new dialog and the site list: read, checked and drawn, whatever
// its kind. The kind is the one the registry gives for the text; a kind it does not know throws, so
// that no sample is skipped.

import { readdirSync, readFileSync } from 'node:fs';
import { openDocument } from '@gravionlabs/cartouche-format';
import { describe, expect, it } from 'vitest';
import { kindRegistry } from '../src/kinds';

const folder = new URL('../../../samples/', import.meta.url);
const samples = readdirSync(folder).map((name) => ({
  name,
  text: readFileSync(new URL(name, folder), 'utf8').replaceAll('\r\n', '\n'),
}));

describe('every file of samples/', () => {
  it('is found', () => {
    expect(samples.map(({ name }) => name)).toContain('shop.er.yaml');
  });

  it.each(samples)('$name is read, has no finding and is in its written form', ({ text }) => {
    const { kind, model } = openDocument(text, kindRegistry);

    expect(kind.validate(model)).toEqual([]);
    expect(kind.serialize(model)).toBe(text);
  });

  it.each(samples)('$name is drawn in light and dark', ({ text }) => {
    const { kind, model } = openDocument(text, kindRegistry);
    const light = kind.svg(model, { theme: 'light' });
    const dark = kind.svg(model, { theme: 'dark' });

    expect(light).toMatch(/^<svg[\s>]/);
    expect(dark).toMatch(/^<svg[\s>]/);
    expect(dark).not.toBe(light);
  });
});
