// Adapted from Ariadne (https://github.com/GravionLabs/ariadne):
// apps/web/src/app/editor/export-menu.ts at commit 58d8016414153d1d95d87b334252690f5e75b6d6.

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { HxButton, HxTooltip } from '@gravionlabs/helix-ui';
import type { OpenDocument } from '../documents/document-registry';
import { Selection } from '../documents/view-state';
import type { OutputFile } from '../host/host';
import { HOST } from '../host/host-token';
import { baseNameOfDocument, PictureCopier, reducedNotice } from './copy-picture';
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
  /** For a PNG, the drawing it is made of, to copy it as a picture. */
  readonly svg?: string;
  /** The file as it is saved, and for a PNG how much it had to be reduced. */
  make(): Promise<{ readonly file: OutputFile; readonly reducedTo?: number }>;
}

/** What the open menu offers. */
interface Offer {
  /** SVG and PNG of the whole diagram. */
  readonly pictures: readonly Entry[];
  /** SVG and PNG of the selection; empty without one, or for a kind that cannot take a part. */
  readonly selected: readonly Entry[];
  /** The files of the exporters, always of the whole diagram. */
  readonly files: readonly Entry[];
}

/**
 * The "Export" menu: the drawing as SVG and PNG, of the whole diagram or of the selection, and each
 * file of the exporters of the kind, saved or, when it is text or a PNG and the host takes pictures,
 * copied. It knows the kind only through its contract.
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
        @if (hasSelection()) {
          <label class="selection">
            <input
              type="checkbox"
              data-export="selection"
              [checked]="onlySelection()"
              (change)="chooseSelection($event)"
            />
            <span class="what">
              Selection only
              <small>SVG and PNG</small>
            </span>
          </label>
        }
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
              @if (canCopy(entry)) {
                <button
                  hx-button
                  type="button"
                  variant="text"
                  severity="secondary"
                  data-export="copy"
                  [attr.aria-label]="'Copy ' + entry.name"
                  (click)="copy(entry)"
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
  private readonly pictureCopier = inject(PictureCopier);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly toggle = viewChild.required<unknown, ElementRef<HTMLButtonElement>>('toggle', {
    read: ElementRef,
  });

  protected readonly canSave = this.host.abilities.has('files');
  /** `null` while the menu is closed. */
  private readonly offer = signal<Offer | null>(null);
  protected readonly onlySelection = signal(false);
  protected readonly hasSelection = computed(() => (this.offer()?.selected.length ?? 0) > 0);
  /** The files listed; `null` while the menu is closed. */
  protected readonly entries = computed<readonly Entry[] | null>(() => {
    const offer = this.offer();
    if (!offer) return null;
    return [...(this.onlySelection() ? offer.selected : offer.pictures), ...offer.files];
  });
  /** The name of the file copied last, while the menu stays open. */
  protected readonly copied = signal<string | null>(null);
  /** Counts openings and closings, so that a late exporter does not open a closed menu. */
  private generation = 0;

  constructor() {
    const selected = computed(() => this.document().injector.get(Selection).ids(), {
      equal: (a, b) => a.length === b.length && a.every((id, i) => id === b[i]),
    });
    // The files are those of one model and one selection: a change, e.g. undo by key, closes the
    // menu.
    effect(() => {
      this.document().store.model();
      selected();
      untracked(() => this.close());
    });
  }

  protected close(): void {
    this.generation++;
    this.offer.set(null);
    this.onlySelection.set(false);
    this.copied.set(null);
  }

  protected async show(): Promise<void> {
    const generation = ++this.generation;
    const { store } = this.document();
    const { kind } = store;
    const model = store.model();
    const baseName = baseNameOfDocument(this.document());
    const pictures = this.pictures(() => model, baseName, 'The diagram');
    const ids = this.document().injector.get(Selection).ids();
    const selected =
      kind.part && ids.length > 0
        ? this.pictures(() => kind.part!(model, ids), `${baseName}-selection`, 'The selection')
        : [];
    const files: Entry[] = [];
    for (const exporter of kind.exporters) {
      try {
        const made = await exporter.export(model, { baseName });
        files.push(...made.map((file) => entry(exporter.label, file)));
      } catch (error) {
        this.failed(`${exporter.label} could not be made`, error);
      }
    }
    // Without files, what cannot be copied is of no use.
    const usable = (list: readonly Entry[]) =>
      list.filter((offered) => this.canSave || this.canCopy(offered));
    if (generation !== this.generation) return;
    this.offer.set({
      pictures: usable(pictures),
      selected: usable(selected),
      files: usable(files),
    });
  }

  protected chooseSelection(event: Event): void {
    this.copied.set(null);
    this.onlySelection.set((event.target as HTMLInputElement).checked);
  }

  /** SVG and PNG of a model, or nothing when there is none or it cannot be drawn. */
  private pictures(of: () => unknown, baseName: string, what: string): Entry[] {
    const { kind } = this.document().store;
    try {
      const model = of();
      if (model === undefined) return [];
      const svg = kind.svg(model, { theme: 'light' });
      const name = `${baseName}.png`;
      return [
        entry('SVG', { name: `${baseName}.svg`, mediaType: SVG_TYPE, content: svg }),
        {
          label: 'PNG',
          name,
          svg,
          make: async () => {
            const { content, reducedTo } = await this.toPng(svg);
            return { file: { name, mediaType: 'image/png', content }, reducedTo };
          },
        },
      ];
    } catch (error) {
      this.failed(`${what} could not be drawn`, error);
      return [];
    }
  }

  protected async save(chosen: Entry): Promise<void> {
    const { store } = this.document();
    this.done();
    try {
      const { file, reducedTo } = await chosen.make();
      const saved = await this.host.exportFiles([file]);
      if (saved && reducedTo !== undefined) {
        store.setNotice(reducedNotice(chosen.name, reducedTo));
      }
    } catch (error) {
      this.failed(`"${chosen.name}" could not be saved`, error);
    }
  }

  protected canCopy({ text, svg }: Entry): boolean {
    return text !== undefined || (svg !== undefined && this.pictureCopier.available);
  }

  /** Within the click: a browser lets a page write to the clipboard only there. */
  protected async copy({ name, text, svg }: Entry): Promise<void> {
    this.files.dismiss();
    this.copied.set(null);
    const generation = this.generation;
    let done = false;
    if (svg !== undefined) {
      done = await this.pictureCopier.copy(this.document(), name, () => svg);
    } else {
      try {
        await this.host.copy({ text });
        done = true;
      } catch (error) {
        this.failed(`"${name}" could not be copied`, error);
      }
    }
    // Not in a menu opened anew while a picture was drawn.
    if (done && generation === this.generation) this.copied.set(name);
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
