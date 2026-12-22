// Every file of `samples/`, which the new dialog and the site list: read, checked and drawn.
import { describe, expect, it } from 'vitest';
import { classDiagramKind } from './class/kind';
import { sequenceDiagramKind } from './sequence/kind';

const samples = Object.entries(
  import.meta.glob('../../../samples/*.uml.yaml', {
    query: '?raw',
    import: 'default',
    eager: true,
  }),
).map(([path, text]) => ({ name: path.split('/').pop()!, text }));

const kinds = [classDiagramKind, sequenceDiagramKind];
const kindOf = (text: string) => kinds.find(({ id }) => text.startsWith(`kind: ${id}\n`));

describe('the samples', () => {
  it.each(kinds)('hold at least three of $id', (kind) => {
    expect(samples.filter(({ text }) => kindOf(text) === kind).length).toBeGreaterThanOrEqual(3);
  });

  it.each(samples)('$name has a title and a description, no finding, and is drawn', ({ text }) => {
    const kind = kindOf(text)!;
    const { model } = kind.parse(text);

    // Each kind gets the model that its own parser made.
    expect((model as { description?: string }).description).toBeTruthy();
    expect((model as { name: string }).name).toBeTruthy();
    expect(kind.validate(model as never)).toEqual([]);
    expect(kind.svg(model as never, { theme: 'light' })).toMatch(/^<svg[\s>]/);
  });
});
