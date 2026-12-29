import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  DOCUMENT,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { HxButton, HxTooltip } from '@gravionlabs/helix-ui';
import type { Canvas } from '../canvas/canvas';
import { ViewMode } from '../canvas/view-mode';
import type { DocumentStore } from '../documents/document-store';
import type { CommandContribution, CommandGroup } from '../documents/editor-kind';
import type { Selection } from '../documents/view-state';
import {
  ariaKeys,
  isMac,
  keyCaps,
  kindShortcuts,
  mayRun,
  type Shortcut,
  shortcutById,
  shortcutOf,
} from '../shortcuts/shortcuts';
import { KeyRuns } from '../shortcuts/key-runs';
import { Icon, type IconName } from './icon';

interface Action {
  readonly id: string;
  readonly label: string;
  /** Where the tooltip says something else than the name. */
  readonly tooltip?: string;
  /** For a button that switches a setting on and off. */
  readonly pressed?: boolean;
  readonly icon?: IconName;
  readonly path?: string;
  /** From the list of shortcuts, by the id of the action. */
  readonly shortcut?: Shortcut;
  readonly enabled: boolean;
  /** Why it is not enabled. */
  readonly reason?: string;
  run(): void;
}

/** What a button that cannot be used says about why. */
function reasonOf(command: CommandContribution): Pick<Action, 'reason' | 'tooltip'> {
  const reason = (command.enabled?.() ?? true) ? undefined : command.disabledReason?.();
  return reason === undefined ? {} : { reason, tooltip: `${command.label}: ${reason}` };
}

/** The shortcuts of a document that are no button. */
const UNSEEN = ['select-all', 'clear-selection'];

/**
 * The floating toolbar over the canvas: undo, redo, zoom, fit, zoom to the selection, full screen, the shortcuts, and
 * between them what a kind adds and what is put inside. It also listens for the shortcuts of the
 * document: its own actions, those of the kind and those on the selection.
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
    @if (leading().length > 0) {
      <span class="divider" role="separator" aria-orientation="vertical"></span>
    }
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
          class="tool"
          [attr.data-action]="action.id"
          [attr.data-on]="action.pressed ? '' : null"
          [attr.aria-pressed]="action.pressed ?? null"
          [attr.aria-label]="action.label"
          [attr.aria-disabled]="action.enabled ? null : true"
          [attr.aria-keyshortcuts]="aria(action)"
          [attr.aria-description]="action.reason ?? null"
          [hx-tooltip]="action.tooltip ?? action.label"
          [hxTooltipShortcut]="caps(action)"
          hxTooltipPosition="top"
          (click)="run(action)"
        >
          <cx-icon [name]="action.icon" [path]="action.path" />
        </button>
      }
    </ng-template>
  `,
  styleUrl: './tool-button.css',
  styles: `
    /* As wide as its buttons, and in rows where the canvas is narrower than that. */
    :host {
      box-sizing: border-box;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: center;
      gap: 2px;
      width: max-content;
      padding: 4px;
      background: var(--h-surface-card);
      border: 1px solid var(--cx-float-border-color);
      border-radius: var(--cx-float-radius);
      box-shadow: var(--cx-float-shadow);
    }
    /* Nothing put inside: one line is enough. */
    .divider + .divider {
      display: none;
    }
    .divider {
      flex: none;
      width: 1px;
      height: 18px;
      margin: 0 2px;
      background: var(--h-content-border-color);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EditorToolbar {
  readonly canvas = input<Canvas | null>(null);
  readonly store = input<DocumentStore | null>(null);
  readonly commands = input<readonly CommandContribution[]>([]);
  readonly selection = input<Selection | null>(null);
  /** Off where the host has undo and redo: no buttons, and their keys are not caught. */
  readonly history = input(true);
  /** The kind of the document has elements to find: there is a button for it. */
  readonly searchable = input(false);
  /** The button or the key of the search was used. */
  readonly find = output<void>();
  /** The button of the shortcuts was used. */
  readonly help = output<void>();

  private readonly document = inject(DOCUMENT);
  private readonly runs = inject(KeyRuns);
  private readonly viewMode = inject(ViewMode);
  private readonly mac = isMac(this.document.defaultView);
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
    const added = (group: CommandGroup): Action[] =>
      this.commands()
        .filter((command) => command.group === group)
        .map((command) => ({
          id: command.id,
          label: command.label,
          path: command.icon,
          enabled: command.enabled?.() ?? true,
          ...reasonOf(command),
          run: () => command.run(),
        }));
    const full = this.fullScreen();
    return [
      [
        // What a kind offers to edit is left out where nothing can be written.
        ...(this.viewMode.readOnly() ? [] : added('edit')),
        ...(this.history()
          ? [
              {
                id: 'undo',
                label: 'Undo',
                icon: 'undo',
                enabled: store?.canUndo() ?? false,
                run: () => store?.undo(),
              },
              {
                id: 'redo',
                label: 'Redo',
                icon: 'redo',
                enabled: store?.canRedo() ?? false,
                run: () => store?.redo(),
              },
            ]
          : []),
      ],
      added('layout'),
      added('problems'),
      [
        ...(this.searchable()
          ? [
              {
                id: 'find',
                label: 'Find an element',
                icon: 'search',
                enabled: !!canvas,
                run: () => this.find.emit(),
              },
            ]
          : []),
        {
          id: 'view-mode',
          label: 'View mode',
          tooltip: 'View mode: hide the controls that add something',
          pressed: this.viewMode.on(),
          icon: 'viewMode',
          enabled: !this.viewMode.readOnly(),
          run: () => this.viewMode.toggle(),
        },
        {
          id: 'zoom-in',
          label: 'Zoom in',
          icon: 'zoomIn',
          enabled: !!canvas,
          run: () => canvas?.zoomIn(),
        },
        {
          id: 'zoom-out',
          label: 'Zoom out',
          icon: 'zoomOut',
          enabled: !!canvas,
          run: () => canvas?.zoomOut(),
        },
        {
          id: 'fit',
          label: 'Fit to screen',
          icon: 'fit',
          enabled: !!canvas,
          run: () => canvas?.fit(),
        },
        {
          id: 'zoom-selection',
          label: 'Zoom to selection',
          icon: 'zoomSelection',
          enabled: !!canvas && !!this.selection()?.ids().length,
          run: () => canvas?.fitSelection(),
        },
        {
          id: 'full-screen',
          // The name stays: `aria-pressed` says that it is on.
          label: 'Full screen',
          tooltip: full ? 'Exit full screen' : 'Full screen',
          pressed: full,
          icon: full ? 'exitFullScreen' : 'fullScreen',
          enabled: this.document.fullscreenEnabled ?? false,
          run: () => this.toggleFullScreen(),
        },
        {
          id: 'shortcuts',
          label: 'Keyboard shortcuts',
          icon: 'help',
          enabled: true,
          run: () => this.help.emit(),
        },
      ],
    ]
      .filter((group) => group.length > 0)
      .map((group) => group.map((action) => this.withShortcut(action as Action)));
  });

  private readonly shortcuts = computed<readonly Shortcut[]>(() => [
    ...this.groups()
      .flat()
      // `?` is the shell's: it also works without a document.
      .flatMap(({ id, shortcut }) => (shortcut && id !== 'shortcuts' ? [shortcut] : [])),
    ...UNSEEN.map((id) => shortcutById(id)!),
  ]);

  /** The groups before what is put inside (the problems), and the view after it. */
  protected readonly leading = computed(() => this.groups().slice(0, -1));
  protected readonly view = computed(() => this.groups().at(-1));

  protected asActions(group: unknown): readonly Action[] {
    return group as readonly Action[];
  }

  protected run(action: Action): void {
    if (action.enabled) action.run();
  }

  protected aria(action: Action): string | null {
    return action.shortcut ? ariaKeys(action.shortcut, this.mac) : null;
  }

  /** The first alternative, for the tooltip. */
  protected caps(action: Action): string[] | undefined {
    return action.shortcut && keyCaps(action.shortcut.keys[0], this.mac);
  }

  /** Not while the user types or answers a question. */
  protected onKey(event: KeyboardEvent): void {
    const shortcut = shortcutOf(event, this.shortcuts());
    if (!shortcut || this.document.querySelector('dialog[open]')) return;
    // There the key stays the search of the text, also outside the code editor.
    if (shortcut.id === 'find' && (event.target as Element).closest?.('cx-source-panel')) return;
    if (shortcut.id === 'select-all') {
      // Also without a diagram to select in: the text of the whole page is never meant.
      event.preventDefault();
      if (mayRun(event, shortcut, this.document)) this.selectAll();
      return;
    }
    if (shortcut.id === 'clear-selection') {
      if (!this.selection()?.ids().length || !mayRun(event, shortcut, this.document)) return;
      event.preventDefault();
      this.selection()?.clear();
      return;
    }
    const action = this.groups()
      .flat()
      .find((candidate) => candidate.id === shortcut.id);
    if (!action?.enabled) return;
    event.preventDefault();
    if (mayRun(event, shortcut, this.document) && this.runs.claim(shortcut.id, 'key')) {
      action.run();
    }
  }

  private withShortcut(action: Action): Action {
    const shortcut =
      shortcutById(action.id) ??
      kindShortcuts(this.commands()).find((candidate) => candidate.id === action.id);
    return { ...action, shortcut };
  }

  private selectAll(): void {
    const store = this.store();
    if (!store) return;
    // The canvas knows what its view hides.
    const places = this.canvas()?.places() ?? store.kind.layout(store.model()).elements;
    this.selection()?.set([...places.keys()]);
  }

  private toggleFullScreen(): void {
    const done = this.document.fullscreenElement
      ? this.document.exitFullscreen()
      : this.document.documentElement.requestFullscreen();
    // The browser may refuse; the button then stays as it is.
    done.catch((error: unknown) => console.error(error));
  }
}
