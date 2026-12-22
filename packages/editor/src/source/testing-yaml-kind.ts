// A kind of the tests with a YAML text and paths, unlike the boxes of `documents/testing-kind.ts`.
import {
  DiagramFormatError,
  type DiagramKind,
  readYaml,
  writeYaml,
} from '@gravionlabs/cartouche-format';

export interface Items {
  readonly items: readonly { readonly id: string; readonly name: string }[];
}

export const itemKind: DiagramKind<Items> = {
  id: 'items',
  label: 'item list',
  filePatterns: ['*.yaml'],
  create: () => ({
    items: [
      { id: 'a', name: 'Alpha' },
      { id: 'b', name: 'Beta' },
    ],
  }),
  parse: (text) => {
    const { items } = (readYaml(text) ?? {}) as Partial<Items>;
    if (!Array.isArray(items)) throw new DiagramFormatError('items must be a list');
    const bad = items.findIndex((item) => typeof item.name !== 'string');
    if (bad >= 0) throw new DiagramFormatError('A name is text.', ['items', bad, 'name']);
    return { model: { items }, notes: [] };
  },
  serialize: (model) => writeYaml(model),
  validate: () => [],
  layout: () => ({ bounds: { x: 0, y: 0, width: 0, height: 0 }, elements: new Map() }),
  pathOf: ({ items }, id) => {
    const index = items.findIndex((item) => item.id === id);
    return index < 0 ? undefined : ['items', index];
  },
  elementAt: ({ items }, [list, index]) =>
    list === 'items' && typeof index === 'number' ? items[index]?.id : undefined,
  svg: () => '<svg/>',
  exporters: [],
};
