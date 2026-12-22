// Adapted from Ariadne (https://github.com/GravionLabs/ariadne):
// apps/web/src/app/editor/export-menu.ts at commit 58d8016414153d1d95d87b334252690f5e75b6d6.

import {
  ChangeDetectionStrategy,
  Component,
  effect,
  ElementRef,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { PNG_MAX_SIDE, PNG_SCALE } from '@gravionlabs/cartouche-format';
import { HxButton, HxTooltip } from '@gravionlabs/helix-ui';
import type { OpenDocument } from '../documents/document-registry';
import type { OutputFile } from '../host/host';
import { HOST } from '../host/host-token';
import { DocumentFiles } from './document-files';
import { Icon } from './icon';
import { SVG_TO_PNG } from './png';

/** One file the menu offers. */
interface Entry {
  /** The renderer it comes from. */
  readonly label: string;
  readonly name: string;
  /** The text, when it can be copied. */
  readonly text?: string;
  /** The file as it is saved, and for a PNG how much it had to be reduced. */
  make(): Promise<{ readonly file: OutputFile; readonly reducedTo?: number }>;
}

/**
 * The "Export" menu: the drawing as SVG and PNG, and each file of the exporters of the kind, saved
 * or, when it is text, copied. It knows the kind only through its contract.
 */
@Component({
  selector: 'cx-export-menu',
  imports: [HxButton, HxTooltip, Icon],
  host: {
    '(keydown.escape)': 'closeByKey($event)',
    '(document:pointerdown)': 'closeOutside($event)',
  },
  template: `
    <button
      #toggle
      hx-button
      type="button"
      variant="text"
      severity="secondary"
      data-action="export"
      aria-haspopup="dialog"
      [attr.aria-expanded]="entries() !== null"
      hx-tooltip="Export the diagram"
      (click)="entries() === null ? show() : close()"
    >
      <cx-icon name="download" />
      <span class="cx-label">Export</span>
      <cx-icon class="arrow" name="menuArrow" />
    </button>
    @if (entries(); as list) {
      <section class="panel" role="dialog" aria-label="Export">
        <ul>
          @for (entry of list; track entry.name) {
            <li [attr.data-file]="entry.name">
              <span class="what">
                <strong>{{ entry.label }}</strong>
                <small>{{ entry.name }}</small>
              </span>
              @if (canSave) {
                <button
                  hx-button
                  type="button"
                  variant="text"
                  severity="secondary"
                  data-export="save"
                  [attr.aria-label]="'Download ' + entry.name"
                  (click)="save(entry)"
                >
                  Download
                </button>
              }
              @if (entry.text !== undefined) {
                <button
                  hx-button
                  type="button"
                  variant="text"
                  severity="secondary"
                  data-export="copy"
                  [attr.aria-label]="'Copy ' + entry.name"
                  (click)="copy(entry, entry.text)"
                >
                  {{ copied() === entry.name ? 'Copied' : 'Copy' }}
                </button>
              }
            </li>
          }
        </ul>
        <span class="announce" role="status">
          @if (copied(); as name) {
            {{ name }} was copied to the clipboard.
          }
        </span>
      </section>
    }
  `,
  styleUrl: './export-menu.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ExportMenu {
  readonly document = input.required<OpenDocument>();

  private readonly host = inject(HOST);
  private readonly files = inject(DocumentFiles);
  private readonly toPng = inject(SVG_TO_PNG);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly toggle = viewChild.required<unknown, ElementRef<HTMLButtonElement>>('toggle', {
    read: ElementRef,
  });

  protected readonly canSave = this.host.abilities.has('files');
  /** `null` while the menu is closed. */
  protected readonly entries = signal<readonly Entry[] | null>(null);
  /** The name of the file copied last, while the menu stays open. */
  protected readonly copied = signal<string | null>(null);
  /** Counts openings and closings, so that a late exporter does not open a closed menu. */
  private generation = 0;

  constructor() {
    // The files are those of one model: a change, e.g. undo by key, closes the menu.
    effect(() => {
      this.document().store.model();
      untracked(() => this.close());
    });
  }

  protected close(): void {
    this.generation++;
    this.entries.set(null);
    this.copied.set(null);
  }

  protected async show(): Promise<void> {
    const generation = ++this.generation;
    const { store } = this.document();
    const { kind } = store;
    const model = store.model();
    const file = store.file();
    const baseName = baseNameOf(file?.name ?? store.name(), kind.filePatterns, file !== null);
    const entries: Entry[] = [];
    try {
      const svg = kind.svg(model, { theme: 'light' });
      entries.push(entry('SVG', { name: `${baseName}.svg`, mediaType: SVG_TYPE, content: svg }));
      // A PNG cannot be copied as text, so without files there is nothing to do with it.
      if (this.canSave) {
        const name = `${baseName}.png`;
        entries.push({
          label: 'PNG',
          name,
          make: async () => {
            const { content, reducedTo } = await this.toPng(svg);
            return { file: { name, mediaType: 'image/png', content }, reducedTo };
          },
        });
      }
    } catch (error) {
      this.failed('The diagram could not be drawn', error);
    }
    for (const exporter of kind.exporters) {
      try {
        const files = await exporter.export(model, { baseName });
        entries.push(...files.map((file) => entry(exporter.label, file)));
      } catch (error) {
        this.failed(`${exporter.label} could not be made`, error);
      }
    }
    // Without files, a binary file can be neither saved nor copied.
    const usable = entries.filter((offered) => this.canSave || offered.text !== undefined);
    if (generation === this.generation) this.entries.set(usable);
  }

  protected async save(chosen: Entry): Promise<void> {
    const { store } = this.document();
    this.done();
    try {
      const { file, reducedTo } = await chosen.make();
      const saved = await this.host.exportFiles([file]);
      if (saved && reducedTo !== undefined) {
        store.setNotice(
          `"${chosen.name}" is reduced to ${reducedTo.toFixed(2)} times the size of the SVG instead of ${PNG_SCALE}, to stay within ${PNG_MAX_SIDE} px per side.`,
        );
      }
    } catch (error) {
      this.failed(`"${chosen.name}" could not be saved`, error);
    }
  }

  protected async copy(chosen: Entry, text: string): Promise<void> {
    this.files.dismiss();
    this.copied.set(null);
    try {
      await this.host.copy({ text });
      this.copied.set(chosen.name);
    } catch (error) {
      this.failed(`"${chosen.name}" could not be copied`, error);
    }
  }

  protected closeByKey(event: Event): void {
    if (this.entries() === null) return;
    event.preventDefault();
    this.done();
  }

  protected closeOutside(event: Event): void {
    if (!this.element.nativeElement.contains(event.target as Node)) this.close();
  }

  private done(): void {
    this.files.dismiss();
    this.close();
    this.toggle().nativeElement.focus();
  }

  private failed(what: string, error: unknown): void {
    console.error(error);
    this.files.report(`${what}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

const SVG_TYPE = 'image/svg+xml';

function entry(label: string, file: OutputFile): Entry {
  return {
    label,
    name: file.name,
    text: typeof file.content === 'string' ? file.content : undefined,
    make: async () => ({ file }),
  };
}

/**
 * The name without the ending of the kind. Else a file loses its last extension, but the name of a
 * document without a file, such as `Order 2.0`, only an ending of YAML or JSON.
 */
function baseNameOf(name: string, patterns: readonly string[], isFile: boolean): string {
  const ending = patterns
    .map((pattern) => pattern.replace(/^\*/, ''))
    .find((candidate) => name.endsWith(candidate) && name.length > candidate.length);
  if (ending) return name.slice(0, -ending.length);
  return name.replace(isFile ? /(?<=.)\.[^.]*$/ : /(?<=.)(\.uml)?\.(ya?ml|json)$/i, '');
}
