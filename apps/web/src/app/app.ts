import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { HxAppShell, HxAppToolbar } from '@gravionlabs/helix-app/frame';
import { HxButton, HxColorMode, HxTheme } from '@gravionlabs/helix-ui';
import { QuestionDialog } from './host/question-dialog';

const NEXT_MODE: Record<HxColorMode, HxColorMode> = {
  system: 'light',
  light: 'dark',
  dark: 'system',
};

const MODE_LABEL: Record<HxColorMode, string> = {
  system: 'System',
  light: 'Light',
  dark: 'Dark',
};

@Component({
  selector: 'app-root',
  imports: [HxAppShell, HxAppToolbar, HxButton, QuestionDialog, RouterOutlet],
  templateUrl: './app.html',
  styleUrl: './app.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {
  private readonly theme = inject(HxTheme);

  protected readonly themeLabel = computed(() => `Theme: ${MODE_LABEL[this.theme.mode()]}`);

  protected switchTheme(): void {
    this.theme.setMode(NEXT_MODE[this.theme.mode()]);
  }
}
