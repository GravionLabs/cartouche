import { inject, Injectable } from '@angular/core';
import { isRelativePath } from '@gravionlabs/cartouche-format/relative-path';
import { EDITOR_KINDS } from '../documents/editor-kind';
import type { FileRef } from '../host/host';
import { HOST } from '../host/host-token';
import { DocumentFiles, reason } from './document-files';

/**
 * Opens the diagrams that a document names by a path (ADR 1017). The host alone turns the path into
 * a file and says which it may reach; here it stays the text of the document.
 */
@Injectable({ providedIn: 'root' })
export class LinkedFiles {
  private readonly host = inject(HOST);
  private readonly files = inject(DocumentFiles);
  private readonly patterns = [
    ...new Set(inject(EDITOR_KINDS).flatMap(({ filePatterns }) => filePatterns)),
  ];

  /** Whether to offer opening `path`, named in the document of the file `from`. */
  canOpen(from: FileRef | null, path: string | undefined): boolean {
    return (
      this.host.abilities.has('linked-files') && from !== null && !!path && isRelativePath(path)
    );
  }

  /**
   * Shows the file in its tab, which is new unless the file is open. Resolves to a message that names
   * the path when it cannot be opened, else to `null`.
   */
  async open(from: FileRef, path: string): Promise<string | null> {
    let problem: string | null;
    try {
      const file = await this.host.openLinked(from, path, this.patterns);
      problem = file && (await this.files.showDiagram(file));
    } catch (error) {
      problem = reason(error);
    }
    return problem === null ? null : `"${path}" could not be opened: ${problem}`;
  }
}
