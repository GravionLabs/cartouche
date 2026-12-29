// What `cartouche export` writes. It asks the kind of the document for its renderers and names no kind.

import { type KindRegistry, openDocument, type SvgOptions } from '@gravionlabs/cartouche-format';
import { kindRegistry } from './kinds';
import { renderPng } from './png';
import { RenderError } from './render-error';
import type { Form, Target } from './targets';

/** The id of the exporter that a target is, where it is not the drawing. */
const EXPORTERS = {
  mermaid: 'mermaid',
  plantuml: 'plantuml',
  md: 'markdown',
  json: 'json',
} as const;

export interface ExportRequest {
  /** `yaml` is the document itself, as its kind writes it. */
  readonly to: Target | Extract<Form, 'yaml'>;
  /** For `svg` and `png`. */
  readonly theme?: SvgOptions['theme'];
  /** For `svg` and `png`. */
  readonly background?: SvgOptions['background'];
  /** The name of the written file without extensions, which a Markdown page names its picture after. */
  readonly baseName: string;
}

/** What is written, and for a PNG how much it had to be reduced. */
export interface Exported {
  readonly content: string | Uint8Array;
  /** What follows `baseName` in the name of the file, such as `.svg` or `.er.json`. */
  readonly ending: string;
  readonly reducedTo?: number;
}

/**
 * The export of one document.
 *
 * @throws DiagramFormatError for a text that is not a readable document.
 * @throws RenderError when a PNG cannot be drawn or the kind has no export to the target.
 */
export async function exportDocument(
  text: string,
  { to, theme, background, baseName }: ExportRequest,
  registry: KindRegistry = kindRegistry,
): Promise<Exported> {
  const { kind, model } = openDocument(text, registry);
  // `yaml` is for `convert`, which names its file itself and has no use for the ending.
  if (to === 'yaml') return { content: kind.serialize(model), ending: '.yaml' };
  if (to === 'svg') return { content: kind.svg(model, { theme, background }), ending: '.svg' };
  if (to === 'png')
    return { ...(await renderPng(kind.svg(model, { theme, background }))), ending: '.png' };

  const exporter = kind.exporters.find(({ id }) => id === EXPORTERS[to]);
  if (!exporter) throw new RenderError(`A ${kind.id} has no export to "${to}".`);
  const files = await exporter.export(model, { baseName });
  if (files.length !== 1) throw new Error(`The export "${to}" of "${kind.id}" is not one file`);
  const [{ name, content }] = files as [(typeof files)[number]];
  return { content, ending: name.slice(baseName.length) };
}
