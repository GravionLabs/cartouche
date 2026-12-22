// What `cartouche export` writes. It asks the kind of the document for its renderers and names no kind.

import { type KindRegistry, openDocument, type SvgOptions } from '@gravionlabs/cartouche-format';
import { kindRegistry } from './kinds';
import { renderPng } from './png';
import type { Form, Target } from './targets';

/** The id of the exporter that a target is, where it is not the drawing. */
const EXPORTERS = { mermaid: 'mermaid', md: 'markdown', json: 'json' } as const;

export interface ExportRequest {
  /** `yaml` is the document itself, as its kind writes it. */
  readonly to: Target | Extract<Form, 'yaml'>;
  /** For `svg` and `png`. */
  readonly theme?: SvgOptions['theme'];
  /** The name of the written file without extensions, which a Markdown page names its picture after. */
  readonly baseName: string;
}

/** What is written, and for a PNG how much it had to be reduced. */
export interface Exported {
  readonly content: string | Uint8Array;
  readonly reducedTo?: number;
}

/**
 * The export of one document.
 *
 * @throws DiagramFormatError for a text that is not a readable document.
 * @throws RenderError when a PNG cannot be drawn.
 */
export async function exportDocument(
  text: string,
  { to, theme, baseName }: ExportRequest,
  registry: KindRegistry = kindRegistry,
): Promise<Exported> {
  const { kind, model } = openDocument(text, registry);
  if (to === 'yaml') return { content: kind.serialize(model) };
  if (to === 'svg') return { content: kind.svg(model, { theme }) };
  if (to === 'png') return renderPng(kind.svg(model, { theme }));

  const exporter = kind.exporters.find(({ id }) => id === EXPORTERS[to]);
  const files = await exporter?.export(model, { baseName });
  if (files?.length !== 1) throw new Error(`The kind "${kind.id}" has no export to "${to}"`);
  return { content: files[0]!.content };
}
