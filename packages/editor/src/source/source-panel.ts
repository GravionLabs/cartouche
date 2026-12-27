// Copied and adapted from Ariadne (https://github.com/GravionLabs/ariadne):
// apps/web/src/app/editor/source-panel.ts.

import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  OnInit,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import type { OpenDocument } from '../documents/document-registry';
import { Selection, SourceDraft } from '../documents/view-state';
import { KeyRuns } from '../shortcuts/key-runs';
import { Icon } from '../shell/icon';
import { CODE_EDITOR_FACTORY, type CodeEditor } from './code-editor';
import { SourceSync } from './source-sync';

/**
 * The text of a document next to its diagram. It works through `DiagramKind` alone. It is made anew
 * for another document; {@link SourceSync} keeps text and diagram in step while it is open.
 */
@Component({
  selector: 'cx-source-panel',
  imports: [Icon],
  host: { role: 'region', 'aria-label': 'Diagram source' },
  templateUrl: './source-panel.html',
  styleUrl: './source-panel.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SourcePanel implements OnInit {
  readonly document = input.required<OpenDocument>();
  /** Off where the host has the undo: the keys then reach it. */
  readonly history = input(true);
  readonly closed = output<void>();

  private readonly createEditor = inject(CODE_EDITOR_FACTORY);
  private readonly runs = inject(KeyRuns);
  private readonly mount = viewChild.required<ElementRef<HTMLElement>>('editor');

  protected sync!: SourceSync;
  private selection!: Selection;
  private draft!: SourceDraft;
  private readonly typed = () => this.sync.unapplied();
  private readonly editor = signal<CodeEditor | null>(null);
  protected readonly failed = signal(false);
  protected readonly loading = signal(true);
  private destroyed = false;
  /** The selection last scrolled to, or made in the text: the text does not move for it again. */
  private shown = '';

  constructor() {
    afterNextRender(() => void this.load());

    // Diagram to text.
    effect(() => {
      const { store } = this.document();
      store.model();
      store.schemaLine();
      untracked(() => this.sync.modelChanged());
    });
    effect(() => this.editor()?.setText(this.sync.text()));
    effect(() => {
      const editor = this.editor();
      const status = this.sync.status();
      editor?.showError(status.kind === 'error' ? status.error : null);
    });
    // Selected elements to their places in the text.
    effect(() => {
      const editor = this.editor();
      if (!editor) return;
      const ids = this.selection.ids();
      this.sync.text();
      const ranges = this.sync.rangesOf(ids);
      editor.setText(this.sync.text());
      editor.mark(ranges);
      const key = JSON.stringify(ids);
      if (key === this.shown || (ids.length > 0 && ranges.length === 0)) return;
      this.shown = key;
      if (ranges[0]) editor.scrollTo(ranges[0]);
    });

    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      this.sync?.close();
      if (this.draft?.unapplied === this.typed) this.draft.unapplied = null;
      this.editor()?.destroy();
    });
  }

  ngOnInit(): void {
    const { store, injector } = this.document();
    this.selection = injector.get(Selection);
    this.draft = injector.get(SourceDraft);
    this.sync = new SourceSync(store, this.draft);
    this.draft.unapplied = this.typed;
  }

  /** Reads a text that was just typed now instead of after the pause. */
  flush(): void {
    this.sync?.flush();
  }

  /** The text if it says something the diagram does not: it is not valid, or not read yet. */
  unapplied(): string | undefined {
    return this.sync?.unapplied();
  }

  protected reveal(line: number, column: number): void {
    this.editor()?.reveal(line, column);
  }

  /** The element at the cursor gets selected; a cursor elsewhere leaves the selection. */
  private select(line: number, column: number): void {
    const id = this.sync.elementAt(line, column);
    if (id === undefined) return;
    this.shown = JSON.stringify([id]);
    this.selection.set([id]);
  }

  protected async load(): Promise<void> {
    this.loading.set(true);
    this.failed.set(false);
    try {
      const editor = await this.createEditor(this.mount().nativeElement, {
        text: this.sync.text(),
        history: this.history(),
        onChange: (text) => this.sync.edit(text),
        onCursor: (line, column) => this.select(line, column),
        onBlur: () => this.sync.flush(),
        claimKey: (id) => this.runs.claim(id, 'key'),
      });
      if (this.destroyed) editor.destroy();
      else this.editor.set(editor);
    } catch (error) {
      console.error(error);
      this.failed.set(true);
    }
    this.loading.set(false);
  }
}
