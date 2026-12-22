// Kinds that exist only in the tests.
import { type DiagramKind, readYaml } from '@gravionlabs/cartouche-format';

export interface Note {
  readonly name: string;
}

export function noteKind(id: string, claims?: (document: unknown) => boolean): DiagramKind<Note> {
  return {
    id,
    label: id,
    filePatterns: [`*.${id}.yaml`],
    ...(claims && { claims }),
    create: (name) => ({ name }),
    parse: (text) => ({ model: { name: (readYaml(text) as Note).name }, notes: [`read by ${id}`] }),
    serialize: ({ name }) => `kind: ${id}\nname: ${name}\n`,
    validate: () => [],
    layout: () => ({ bounds: { x: 0, y: 0, width: 0, height: 0 }, elements: new Map() }),
    pathOf: () => undefined,
    elementAt: () => undefined,
    svg: () => '<svg/>',
    exporters: [],
  };
}
