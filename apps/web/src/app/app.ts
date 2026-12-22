import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { FileActions, Icon, type IconName } from '@gravionlabs/cartouche-editor';
import { HxAppShell, HxAppToolbar } from '@gravionlabs/helix-app/frame';
import { HxButton, HxColorMode, HxTheme } from '@gravionlabs/helix-ui';
import { QuestionDialog } from './host/question-dialog';

const NEXT_MODE: Record<HxColorMode, HxColorMode> = {
  system: 'light',
  light: 'dark',
  dark: 'system',
};

/** What the theme button shows: the mode it switches to. */
const SWITCH_TO: Record<HxColorMode, { readonly label: string; readonly icon: IconName }> = {
  system: { label: 'System theme', icon: 'systemTheme' },
  light: { label: 'Light theme', icon: 'lightTheme' },
  dark: { label: 'Dark theme', icon: 'darkTheme' },
};

@Component({
  selector: 'app-root',
  imports: [HxAppShell, HxAppToolbar, HxButton, FileActions, Icon, QuestionDialog, RouterOutlet],
  templateUrl: './app.html',
  styleUrl: './app.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {
  private readonly theme = inject(HxTheme);

  protected readonly next = computed(() => SWITCH_TO[NEXT_MODE[this.theme.mode()]]);

  protected switchTheme(): void {
    this.theme.setMode(NEXT_MODE[this.theme.mode()]);
  }
}
