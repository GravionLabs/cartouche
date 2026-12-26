// Modeled on apps/web/src/app/editor/shortcuts-dialog.{ts,html} of GravionLabs/ariadne at 58d8016.

import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DOCUMENT,
  ElementRef,
  inject,
  input,
  viewChild,
} from '@angular/core';
import { HxButton } from '@gravionlabs/helix-ui';
import { Icon } from '../shell/icon';
import { isMac, keyCaps, type Shortcut, SHORTCUT_GROUPS, shownKeys } from './shortcuts';

/**
 * The keyboard shortcuts by group, in a native modal `<dialog>` (focus trap and Escape come with
 * it).
 */
@Component({
  selector: 'cx-shortcuts-dialog',
  imports: [HxButton, Icon],
  template: `
    <dialog #dialog aria-labelledby="shortcuts-title">
      <div class="content">
        <header>
          <h2 id="shortcuts-title">Keyboard shortcuts</h2>
          <button
            hx-button
            type="button"
            variant="text"
            severity="secondary"
            iconOnly
            aria-label="Close"
            (click)="close()"
          >
            <cx-icon name="close" />
          </button>
        </header>
        @for (group of groups(); track group.title) {
          <table>
            <caption>
              {{ group.title }}
            </caption>
            <tbody>
              @for (row of group.rows; track row.id) {
                <tr>
                  <th scope="row">
                    @for (caps of row.keys; track $index; let first = $first) {
                      @if (!first) {
                        <span class="between">{{ row.between }}</span>
                      }
                      <span class="combo">
                        @for (cap of caps; track $index) {
                          <kbd>{{ cap }}</kbd>
                        }
                      </span>
                    }
                  </th>
                  <td>{{ row.name }}</td>
                </tr>
              }
            </tbody>
          </table>
        }
        <p class="note">
          A field you type in keeps its own keys; only
          {{ palette() ? 'Open, Save, Save as and the command palette' : 'Open, Save and Save as' }}
          work there too.
        </p>
      </div>
    </dialog>
  `,
  styles: `
    dialog {
      box-sizing: border-box;
      width: min(32rem, calc(100vw - 2rem));
      max-height: calc(100vh - 2rem);
      padding: 0;
      color: var(--h-text-color);
      background: var(--h-surface-card);
      border: 1px solid var(--h-content-border-color);
      border-radius: calc(2 * var(--h-content-border-radius));
      box-shadow: var(--h-overlay-popover-shadow);
    }
    .content {
      padding: var(--h-space-4);
    }
    header {
      display: flex;
      align-items: center;
      justify-content: space-between;
    }
    h2 {
      margin: 0;
      font-size: 1.1rem;
    }
    table {
      width: 100%;
      margin-top: var(--h-space-3);
      border-collapse: collapse;
    }
    caption {
      text-align: left;
      font-weight: 600;
    }
    th,
    td {
      padding: var(--h-space-1) 0;
      text-align: left;
      vertical-align: top;
      font-weight: normal;
    }
    th {
      width: 55%;
    }
    .combo {
      white-space: nowrap;
    }
    kbd {
      display: inline-block;
      margin-right: 2px;
      padding: 0 var(--h-space-1);
      font-family: var(--h-font-family-mono);
      font-size: 0.85em;
      border: 1px solid var(--h-content-border-color);
      border-radius: var(--h-content-border-radius);
    }
    .between,
    .note {
      color: var(--h-text-muted-color);
    }
    .between {
      margin-inline: var(--h-space-1);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShortcutsDialog {
  readonly shortcuts = input.required<readonly Shortcut[]>();

  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly mac = isMac(inject(DOCUMENT).defaultView);

  /** Whether the program has the command palette. */
  protected readonly palette = computed(() => this.shortcuts().some(({ id }) => id === 'palette'));

  protected readonly groups = computed(() =>
    SHORTCUT_GROUPS.map((title) => ({
      title,
      rows: this.shortcuts()
        .filter((shortcut) => shortcut.group === title)
        .map((shortcut) => ({
          id: shortcut.id,
          name: shortcut.name,
          between: shortcut.range ? 'to' : 'or',
          keys: shownKeys(shortcut).map((keys) => keyCaps(keys, this.mac)),
        })),
    })).filter((group) => group.rows.length > 0),
  );

  constructor() {
    afterNextRender(() => {
      // A click outside the content lands on the dialog itself (its backdrop): that closes it. Mouse
      // only, as Escape and the close button are the keyboard's way.
      const dialog = this.dialog().nativeElement;
      dialog.addEventListener('click', (event) => {
        if (event.target === dialog) this.close();
      });
    });
  }

  open(): void {
    const dialog = this.dialog().nativeElement;
    if (dialog.open) return;
    // jsdom has no `showModal`.
    if (dialog.showModal) dialog.showModal();
    else dialog.open = true;
  }

  close(): void {
    const dialog = this.dialog().nativeElement;
    if (dialog.close) dialog.close();
    else dialog.open = false;
  }
}
