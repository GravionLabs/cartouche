import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  viewChild,
} from '@angular/core';
import { HxButton, HxTooltip } from '@gravionlabs/helix-ui';
import type { OpenDocument } from '../documents/document-registry';
import { Icon } from './icon';
import { SourcePanelState } from './source-panel-state';

/**
 * How a document is looked at, at the end of a bar: the commands its kind puts there, then
 * "Source", which opens the source panel, unless the program has another button for that. Nothing
 * without a document.
 */
@Component({
  selector: 'cx-view-actions',
  imports: [HxButton, HxTooltip, Icon],
  template: `
    @if (document()) {
      @for (command of commands(); track command.id) {
        <button
          hx-button
          type="button"
          variant="text"
          severity="secondary"
          [attr.data-action]="command.id"
          [attr.title]="command.label"
          [attr.aria-pressed]="command.pressed?.() ?? null"
          [attr.aria-disabled]="(command.enabled?.() ?? true) ? null : true"
          (click)="(command.enabled?.() ?? true) && command.run()"
        >
          <cx-icon [path]="command.icon" />
          <span class="cx-label">{{ command.label }}</span>
        </button>
      }
      @if (sourceButton()) {
        <button
          #sourceToggle
          class="source-toggle"
          hx-button
          type="button"
          variant="text"
          severity="secondary"
          [attr.aria-pressed]="source.open()"
          hx-tooltip="Show the diagram as text"
          (click)="source.setOpen(!source.open())"
        >
          <cx-icon name="code" />
          <span class="cx-label">Source</span>
        </button>
      }
    }
  `,
  styles: `
    :host {
      display: flex;
      flex: none;
      align-items: center;
      gap: var(--h-space-1);
    }
    :host:empty {
      display: none;
    }
    button[aria-pressed='true'] {
      background: var(--h-highlight-background);
    }
    button[aria-disabled='true'] {
      opacity: 0.5;
      cursor: default;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ViewActions {
  readonly document = input.required<OpenDocument | null>();
  readonly sourceButton = input(true);

  protected readonly source = inject(SourcePanelState);
  private readonly toggle = viewChild<unknown, ElementRef<HTMLButtonElement>>('sourceToggle', {
    read: ElementRef,
  });

  protected readonly commands = computed(
    () => this.document()?.commands.filter(({ group }) => group === 'bar') ?? [],
  );

  constructor() {
    effect((onCleanup) => {
      const button = this.toggle()?.nativeElement;
      if (button) onCleanup(this.source.registerToggle(button));
    });
  }
}
