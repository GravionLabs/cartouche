// Follows Ariadne (https://github.com/GravionLabs/ariadne): apps/vscode/src/export-formats.ts at
// commit 58d8016414153d1d95d87b334252690f5e75b6d6. Asks the kind of the document for its renderers
// and names no kind; the same files as the export menu of the editor.

import { type KindRegistry, openDocument, type OutputFile } from '@gravionlabs/cartouche-format';

/** Turns SVG into a PNG; `png.ts` does it in the extension, tests give their own. */
export type Rasterise = (svg: string) => Promise<{ content: Uint8Array; reducedTo?: number }>;

export interface ExportFile {
  readonly file: OutputFile;
  /** Pixels per unit of the SVG, when a PNG had to be reduced. */
  readonly reducedTo?: number;
}

export interface ExportChoice {
  readonly label: string;
  make(): Promise<readonly ExportFile[]>;
}

/** `dir/order.uml.yaml`, `dir/order.er.yaml`, `dir/order.mindmap.yaml` and the like → `order`. */
export function baseName(path: string): string {
  const name = path.slice(path.lastIndexOf('/') + 1);
  return name.replace(/(?<=.)\.(uml|er|c4|mindmap|flow|dfd)\.yaml$/i, '');
}

/**
 * What a document can be exported as: its drawing as SVG and PNG, and what its kind offers.
 *
 * @throws DiagramFormatError for a text that is not a readable document.
 */
export function exportChoices(
  text: string,
  name: string,
  registry: KindRegistry,
  rasterise: Rasterise,
): readonly ExportChoice[] {
  const { kind, model } = openDocument(text, registry);
  const draw = () => kind.svg(model, { theme: 'light' });
  return [
    {
      label: 'SVG',
      make: async () => [
        { file: { name: `${name}.svg`, mediaType: 'image/svg+xml', content: draw() } },
      ],
    },
    {
      label: 'PNG',
      make: async () => {
        const { content, reducedTo } = await rasterise(draw());
        return [{ file: { name: `${name}.png`, mediaType: 'image/png', content }, reducedTo }];
      },
    },
    ...kind.exporters.map((exporter) => ({
      label: exporter.label,
      make: async () =>
        (await exporter.export(model, { baseName: name })).map((file) => ({ file })),
    })),
  ];
}
