import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  DOCUMENT,
  inject,
  input,
  signal,
} from '@angular/core';
import { HxButton, HxTooltip } from '@gravionlabs/helix-ui';
import type { Canvas } from '../canvas/canvas';
import type { DocumentStore } from '../documents/document-store';
import type { CommandContribution, CommandGroup } from '../documents/editor-kind';
import { Icon, type IconName } from './icon';

interface Action {
  readonly id: string;
  readonly label: string;
  readonly icon?: IconName;
  readonly path?: string;
  /** The keys, as the tooltip shows them. */
  readonly keys?: readonly string[];
  readonly enabled: boolean;
  run(): void;
}

/**
 * The floating toolbar over the canvas: undo, redo, zoom, fit, full screen, and between them what a
 * kind adds and what is put inside. It also listens for the shortcuts it names.
 */
@Component({
  selector: 'cx-editor-toolbar',
  imports: [HxButton, HxTooltip, Icon, NgTemplateOutlet],
  host: {
    role: 'toolbar',
    'aria-label': 'Edit and view',
    '(document:keydown)': 'onKey($event)',
  },
  template: `
    @for (group of leading(); track $index; let first = $first) {
      @if (!first) {
        <span class="divider" role="separator" aria-orientation="vertical"></span>
      }
      <ng-container *ngTemplateOutlet="buttons; context: { $implicit: group }" />
    }
    <span class="divider" role="separator" aria-orientation="vertical"></span>
    <ng-content />
    <span class="divider" role="separator" aria-orientation="vertical"></span>
    <ng-container *ngTemplateOutlet="buttons; context: { $implicit: view() }" />

    <ng-template #buttons let-group>
      @for (action of asActions(group); track action.id) {
        <button
          hx-button
          type="button"
          variant="text"
          severity="secondary"
          iconOnly
          [attr.data-action]="action.id"
          [attr.aria-label]="action.label"
          [attr.aria-disabled]="action.enabled ? null : true"
          [attr.aria-keyshortcuts]="ariaKeys(action)"
          [hx-tooltip]="action.label"
          [hxTooltipShortcut]="action.keys"
          hxTooltipPosition="top"
          (click)="run(action)"
        >
          <cx-icon [name]="action.icon" [path]="action.path" />
        </button>
      }
    </ng-template>
  `,
  styles: `
    :host {
      display: flex;
      align-items: center;
      gap: var(--h-space-1);
      padding: var(--h-space-1);
      background: var(--h-surface-card);
      border: 1px solid var(--h-content-border-color);
      border-radius: calc(2 * var(--h-content-border-radius));
      box-shadow: var(--h-overlay-popover-shadow);
    }
    button[aria-disabled='true'] {
      cursor: default;
    }
    /* Nothing put inside: one line is enough. */
    .divider + .divider {
      display: none;
    }
    .divider {
      width: 1px;
      height: 1.25rem;
      background: var(--h-content-border-color);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EditorToolbar {
  readonly canvas = input<Canvas | null>(null);
  readonly store = input<DocumentStore | null>(null);
  readonly commands = input<readonly CommandContribution[]>([]);

  private readonly document = inject(DOCUMENT);
  private readonly mac = /Mac|iPhone|iPad/.test(
    this.document.defaultView?.navigator.platform ?? '',
  );
  private readonly fullScreen = signal(!!this.document.fullscreenElement);

  constructor() {
    const changed = () => this.fullScreen.set(!!this.document.fullscreenElement);
    this.document.addEventListener('fullscreenchange', changed);
    inject(DestroyRef).onDestroy(() =>
      this.document.removeEventListener('fullscreenchange', changed),
    );
  }

  /** In the order of Ariadne: editing, layout, problems, view. */
  protected readonly groups = computed<readonly (readonly Action[])[]>(() => {
    const store = this.store();
    const canvas = this.canvas();
    const mod = this.mac ? '⌘' : 'Ctrl';
    const added = (group: CommandGroup): Action[] =>
      this.commands()
        .filter((command) => command.group === group)
        .map((command) => ({
          id: command.id,
          label: command.label,
          path: command.icon,
          keys: command.shortcut?.split('+'),
          enabled: command.enabled?.() ?? true,
          run: () => command.run(),
        }));
    const full = this.fullScreen();
    return [
      [
        ...added('edit'),
        {
          id: 'undo',
          label: 'Undo',
          icon: 'undo',
          keys: [mod, 'Z'],
          enabled: store?.canUndo() ?? false,
          run: () => store?.undo(),
        },
        {
          id: 'redo',
          label: 'Redo',
          icon: 'redo',
          keys: [mod, 'Shift', 'Z'],
          enabled: store?.canRedo() ?? false,
          run: () => store?.redo(),
        },
      ],
      added('layout'),
      added('problems'),
      [
        {
          id: 'zoom-in',
          label: 'Zoom in',
          icon: 'zoomIn',
          keys: ['+'],
          enabled: !!canvas,
          run: () => canvas?.zoomIn(),
        },
        {
          id: 'zoom-out',
          label: 'Zoom out',
          icon: 'zoomOut',
          keys: ['-'],
          enabled: !!canvas,
          run: () => canvas?.zoomOut(),
        },
        {
          id: 'fit',
          label: 'Fit to screen',
          icon: 'fit',
          keys: ['0'],
          enabled: !!canvas,
          run: () => canvas?.fit(),
        },
        {
          id: 'full-screen',
          label: full ? 'Exit full screen' : 'Full screen',
          icon: full ? 'exitFullScreen' : 'fullScreen',
          keys: ['F'],
          enabled: this.document.fullscreenEnabled ?? false,
          run: () => this.toggleFullScreen(),
        },
      ],
    ].filter((group) => group.length > 0) as Action[][];
  });

  /** The groups before what is put inside (the problems), and the view after it. */
  protected readonly leading = computed(() => this.groups().slice(0, -1));
  protected readonly view = computed(() => this.groups().at(-1));

  protected asActions(group: unknown): readonly Action[] {
    return group as readonly Action[];
  }

  protected run(action: Action): void {
    if (action.enabled) action.run();
  }

  protected ariaKeys(action: Action): string | null {
    return (
      action.keys
        ?.map((key) => (key === '⌘' ? 'Meta' : key === 'Ctrl' ? 'Control' : key))
        .join('+') ?? null
    );
  }

  /** Not while the user types or answers a question. */
  protected onKey(event: KeyboardEvent): void {
    if (event.defaultPrevented || isTextEntry(event.target)) return;
    if (this.document.querySelector('dialog[open]')) return;
    const id = shortcutOf(event);
    if (!id) return;
    const action = this.groups()
      .flat()
      .find((candidate) => candidate.id === id);
    if (!action?.enabled) return;
    event.preventDefault();
    action.run();
  }

  private toggleFullScreen(): void {
    const done = this.document.fullscreenElement
      ? this.document.exitFullscreen()
      : this.document.documentElement.requestFullscreen();
    // The browser may refuse; the button then stays as it is.
    done.catch((error: unknown) => console.error(error));
  }
}

function shortcutOf(event: KeyboardEvent): string | null {
  if (event.altKey) return null;
  const key = event.key.toLowerCase();
  if (event.ctrlKey || event.metaKey) {
    if (key === 'z') return event.shiftKey ? 'redo' : 'undo';
    return key === 'y' ? 'redo' : null;
  }
  switch (key) {
    case '+':
    case '=':
      return 'zoom-in';
    case '-':
      return 'zoom-out';
    case '0':
      return 'fit';
    case 'f':
      return event.repeat ? null : 'full-screen';
    default:
      return null;
  }
}

function isTextEntry(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || !!target.closest('input, textarea, select, [contenteditable]'))
  );
}
