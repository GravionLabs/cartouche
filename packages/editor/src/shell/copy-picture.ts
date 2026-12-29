import { inject, Injectable } from '@angular/core';
import type { SvgOptions } from '@gravionlabs/cartouche-format';
import { PNG_MAX_SIDE } from '@gravionlabs/cartouche-format/png-size';
import type { OpenDocument } from '../documents/document-registry';
import { Selection } from '../documents/view-state';
import { HOST } from '../host/host-token';
import { DocumentFiles } from './document-files';
import { ExportPreference } from './export-preference';
import { SVG_TO_PNG } from './png';

/**
 * Copies the PNG of a drawing to the clipboard, for the export menu and the command "Copy Picture".
 * Both methods have to be called within the click: they ask the host before the picture is drawn.
 */
@Injectable({ providedIn: 'root' })
export class PictureCopier {
  private readonly host = inject(HOST);
  private readonly files = inject(DocumentFiles);
  private readonly toPng = inject(SVG_TO_PNG);
  private readonly preference = inject(ExportPreference);

  /** Whether the host takes pictures on its clipboard. */
  readonly available = this.host.abilities.has('clipboard-image');

  /**
   * Copies the PNG of what `svg` draws with the chosen theme and background, at the chosen scale.
   * It is named `name` in the messages, and the document says so when it had to be reduced. Resolves to whether it was copied; a failure is reported.
   */
  async copy(
    { store }: OpenDocument,
    name: string,
    svg: (options: SvgOptions) => string,
  ): Promise<boolean> {
    this.files.dismiss();
    try {
      const wanted = this.preference.scale();
      const png = this.toPng(svg(this.preference.pictureOptions()), this.preference.pngOptions());
      const image = png.then(({ content }) => content);
      // A host that fails before it takes the picture leaves its failure unheard.
      image.catch(() => {});
      await this.host.copy({ image });
      const { reducedTo } = await png;
      if (reducedTo !== undefined) store.setNotice(reducedNotice(name, reducedTo, wanted));
      return true;
    } catch (error) {
      console.error(error);
      const reason = error instanceof Error ? error.message : String(error);
      this.files.report(`"${name}" could not be copied: ${reason}`);
      return false;
    }
  }

  /** The selection of the document where its kind can draw one, else the whole diagram. */
  async copyDocument(document: OpenDocument): Promise<void> {
    const { store } = document;
    const { kind } = store;
    const model = store.model();
    const ids = document.injector.get(Selection).ids();
    let part: unknown;
    try {
      part = ids.length > 0 ? kind.part?.(model, ids) : undefined;
    } catch (error) {
      console.error(error);
      this.files.report(`The selection could not be drawn: ${String(error)}`);
      return;
    }
    const suffix = part === undefined ? '' : '-selection';
    await this.copy(document, `${baseNameOfDocument(document)}${suffix}.png`, (options) =>
      kind.svg(part ?? model, options),
    );
  }
}

/** What to say about a PNG that is smaller than it should be. */
export function reducedNotice(name: string, reducedTo: number, wanted: number): string {
  return `"${name}" is reduced to ${reducedTo.toFixed(2)} times the size of the SVG instead of ${wanted}, to stay within ${PNG_MAX_SIDE} px per side.`;
}

/**
 * The name of an export, without its ending: the name of the file without the ending of the kind.
 * Else a file loses its last extension, but the name of a document without a file, such as
 * `Order 2.0`, only an ending of YAML or JSON.
 */
export function baseNameOfDocument({ store }: OpenDocument): string {
  const file = store.file();
  const name = file?.name ?? store.name();
  const ending = store.kind.filePatterns
    .map((pattern) => pattern.replace(/^\*/, ''))
    .find((candidate) => name.endsWith(candidate) && name.length > candidate.length);
  if (ending) return name.slice(0, -ending.length);
  return name.replace(file ? /(?<=.)\.[^.]*$/ : /(?<=.)(\.uml)?\.(ya?ml|json)$/i, '');
}
