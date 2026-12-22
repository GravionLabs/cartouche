import { NgComponentOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  viewChild,
} from '@angular/core';
import { HxButton, HxTooltip } from '@gravionlabs/helix-ui';
import { CanvasControls } from '../canvas/canvas-controls';
import { DocumentRegistry, type OpenDocument } from '../documents/document-registry';
import { SourcePanel } from '../source/source-panel';
import { DocumentTabs } from './document-tabs';
import { FileActions, NewDocuments } from './file-actions';
import { Icon } from './icon';
import { SOURCE_MIN_WIDTH, SourcePanelState } from './source-panel-state';
import { EditorToolbar } from './toolbar';

/**
 * The frame of the editor: the tabs, the editor of the document shown, the toolbar over its canvas
 * and, when it is opened, the source panel. Only that editor is mounted, with the injector of its
 * document. It fills its parent and knows no kind of diagram.
 */
@Component({
  selector: 'cx-shell',
  // `SourcePanel` is only used in a `@defer` block, so it is a chunk of its own.
  imports: [
    DocumentTabs,
    EditorToolbar,
    FileActions,
    HxButton,
    HxTooltip,
    Icon,
    NgComponentOutlet,
    SourcePanel,
  ],
  templateUrl: './shell.html',
  styleUrl: './shell.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Shell {
  private readonly registry = inject(DocumentRegistry);
  private readonly toggle = viewChild<unknown, ElementRef<HTMLButtonElement>>('sourceToggle', {
    read: ElementRef,
  });
  private readonly body = viewChild<ElementRef<HTMLElement>>('body');

  protected readonly source = inject(SourcePanelState);
  protected readonly minWidth = SOURCE_MIN_WIDTH;

  /** The address of the icon of the program, shown while no document is open. */
  readonly icon = input<string>();

  /** The active document as a list, so that another document gets another editor. */
  protected readonly shown = computed(() => {
    const active = this.registry.active();
    return active ? [active] : [];
  });
  /** Why a new document could not be made. */
  protected readonly failure = inject(NewDocuments).failure;

  protected canvasOf(document: OpenDocument) {
    return document.injector.get(CanvasControls).canvas();
  }

  protected closeSource(): void {
    this.source.setOpen(false);
    this.toggle()?.nativeElement.focus();
  }

  /** Dragging the divider between the diagram and the source panel. */
  protected startResize(event: PointerEvent): void {
    const handle = event.currentTarget as HTMLElement;
    handle.setPointerCapture(event.pointerId);
    const move = (moved: PointerEvent) => {
      const body = this.body()?.nativeElement.getBoundingClientRect();
      if (body) this.source.resize(body.right - moved.clientX, this.maxWidth());
    };
    const stop = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', stop);
      handle.removeEventListener('pointercancel', stop);
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', stop);
    handle.addEventListener('pointercancel', stop);
    event.preventDefault();
  }

  /** The divider also works from the keyboard: arrows move it, Home and End jump. */
  protected resizeKey(event: KeyboardEvent): void {
    const step = event.shiftKey ? 80 : 24;
    const width = this.source.width();
    const next = {
      ArrowLeft: width + step,
      ArrowRight: width - step,
      Home: this.maxWidth(),
      End: SOURCE_MIN_WIDTH,
    }[event.key];
    if (next === undefined) return;
    this.source.resize(next, this.maxWidth());
    event.preventDefault();
  }

  /** The diagram keeps at least a third of the space. */
  private maxWidth(): number {
    const total = this.body()?.nativeElement.getBoundingClientRect().width || window.innerWidth;
    return Math.floor((total * 2) / 3);
  }
}
