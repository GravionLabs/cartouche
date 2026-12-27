import {
  ChangeDetectionStrategy,
  Component,
  DOCUMENT,
  effect,
  inject,
  untracked,
} from '@angular/core';
import { MenuCommands, type MenuCommand, OPEN_MODAL } from '@gravionlabs/cartouche-editor';
import {
  type HxCommand,
  HxCommandPalette,
  HxCommandRegistry,
  HxPaletteRegistry,
} from '@gravionlabs/helix-app';

/**
 * The command palette: the commands of the editor that can be done now, the same that the native
 * menu of the desktop app has. A chunk of its own, loaded when it is first asked for.
 */
@Component({
  selector: 'app-command-palette',
  imports: [HxCommandPalette],
  template: '<hx-command-palette />',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CommandPalette {
  private readonly page = inject(DOCUMENT);
  private readonly commands = inject(MenuCommands);
  private readonly registry = inject(HxCommandRegistry);
  private readonly palette = inject(HxPaletteRegistry);
  /** What had the focus when the palette was opened. */
  private focused: HTMLElement | null = null;
  private release: (() => void) | undefined;

  constructor() {
    effect((onCleanup) => {
      const commands = this.commands.commands();
      untracked(() => {
        const registered = commands
          // Not the one that opens it, which the native menu has.
          .filter(({ id, enabled }) => enabled !== false && id !== 'palette')
          .map((command) => this.registry.register(this.entry(command)));
        onCleanup(() => registered.forEach((remove) => remove()));
      });
    });
    effect(() => {
      if (this.commands.paletteAsked() > 0) untracked(() => this.open());
    });
    effect(() => {
      if (this.palette.isOpen()) return;
      untracked(() => {
        this.release?.();
        this.release = undefined;
      });
    });
  }

  private open(): void {
    // Not over a dialog, which may have come while the chunk was on its way; nor over itself.
    if (this.page.querySelector(OPEN_MODAL)) return;
    this.focused = this.page.activeElement as HTMLElement | null;
    this.release = this.commands.holdFocus();
    this.palette.open();
  }

  private entry(command: MenuCommand): HxCommand {
    const { id, label, group, shortcut } = command;
    return {
      id,
      title: label,
      group,
      // Helix takes `+` as what joins the keys.
      shortcut: shortcut === '+' ? 'Plus' : shortcut,
      run: () => {
        // The palette is still there. The command acts where the user was, as from the menu.
        (this.page.activeElement as HTMLElement | null)?.blur();
        this.focused?.focus();
        this.commands.runFromPalette(command);
      },
    };
  }
}
