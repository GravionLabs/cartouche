import { inject, Injectable } from '@angular/core';
import type { OpenDocument } from '../documents/document-registry';
import { HOST } from '../host/host-token';
import { DocumentFiles } from './document-files';
import { printPage } from './print-page';

/** Prints the diagram of a document alone on one page, for the export menu and the command "Print…". */
@Injectable({ providedIn: 'root' })
export class DiagramPrinter {
  private readonly host = inject(HOST);
  private readonly files = inject(DocumentFiles);

  /** Whether the host can show a print dialog. */
  readonly available = this.host.abilities.has('print');

  /**
   * The whole diagram, light and without background, whatever the choices for an export say. A
   * failure is reported.
   */
  async print({ store }: OpenDocument): Promise<void> {
    this.files.dismiss();
    try {
      const svg = store.kind.svg(store.model(), {
        theme: 'light',
        background: 'none',
        // The page is in the document of the editor, whose ids it must not repeat.
        idPrefix: 'print-',
      });
      await this.host.print(printPage(svg));
    } catch (error) {
      console.error(error);
      const reason = error instanceof Error ? error.message : String(error);
      this.files.report(`The diagram could not be printed: ${reason}`);
    }
  }
}
